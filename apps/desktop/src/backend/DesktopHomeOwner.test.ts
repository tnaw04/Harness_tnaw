import * as NodeSqlite from "node:sqlite";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as TestClock from "effect/testing/TestClock";

import * as DesktopConfig from "../app/DesktopConfig.ts";
import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import * as DesktopHomeOwner from "./DesktopHomeOwner.ts";

const withTempHome = <A, E>(
  run: (
    userdata: string,
  ) => Effect.Effect<
    A,
    E,
    DesktopEnvironment.DesktopEnvironment | FileSystem.FileSystem | Path.Path
  >,
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const home = yield* fs.makeTempDirectoryScoped({ prefix: "t3-desktop-home-owner-" });
    yield* fs.makeDirectory(`${home}/userdata`, { recursive: true });
    return yield* run(`${home}/userdata`).pipe(
      Effect.provide(
        DesktopEnvironment.layer({
          dirname: "/repo/apps/desktop/src",
          homeDirectory: home,
          platform: "linux",
          processArch: "x64",
          appVersion: "0.0.0",
          appPath: "/repo",
          isPackaged: true,
          resourcesPath: "/missing/resources",
          runningUnderArm64Translation: false,
        }).pipe(
          Layer.provide(
            Layer.mergeAll(NodeServices.layer, DesktopConfig.layerTest({ T3CODE_HOME: home })),
          ),
        ),
      ),
    );
  }).pipe(Effect.provide(NodeServices.layer));

const readOwnerWithRuntimeFile = (contents: string | undefined) =>
  withTempHome((userdata) =>
    Effect.gen(function* () {
      if (contents !== undefined) {
        yield* (yield* FileSystem.FileSystem).writeFileString(
          `${userdata}/server-runtime.json`,
          contents,
        );
      }
      return yield* DesktopHomeOwner.readLiveHomeOwner();
    }),
  );

describe("DesktopHomeOwner.readLiveHomeOwner", () => {
  it.effect("reports a live server recorded in server-runtime.json", () =>
    Effect.gen(function* () {
      const owner = yield* readOwnerWithRuntimeFile(
        JSON.stringify({
          version: 1,
          pid: process.pid,
          port: 3790,
          origin: "http://127.0.0.1:3790",
          startedAt: "2026-01-01T00:00:00.000Z",
          serverVersion: "1.2.3",
        }),
      );
      assert.deepStrictEqual(
        owner,
        Option.some({
          pid: process.pid,
          port: 3790,
          origin: "http://127.0.0.1:3790",
          serverVersion: "1.2.3",
        }),
      );
      const message = DesktopHomeOwner.homeOwnedMessage(owner);
      assert.include(message, `PID ${process.pid}`);
      assert.include(message, "3790");
      assert.include(message, "1.2.3");
    }),
  );

  it.effect("recognizes the Harness server with its loopback address and owner ID", () =>
    Effect.gen(function* () {
      const owner = yield* readOwnerWithRuntimeFile(
        JSON.stringify({
          pid: process.pid,
          port: 3790,
          ownerId: "current-owner",
          host: "127.0.0.1",
          origin: "http://127.0.0.1:3790",
          harnessHeadless: true,
        }),
      );
      assert.deepStrictEqual(
        owner,
        Option.some({
          pid: process.pid,
          port: 3790,
          ownerId: "current-owner",
          host: "127.0.0.1",
          origin: "http://127.0.0.1:3790",
          harnessHeadless: true,
        }),
      );
    }),
  );

  it.effect("ignores a missing, malformed or dead owner record", () =>
    Effect.gen(function* () {
      assert.isTrue(Option.isNone(yield* readOwnerWithRuntimeFile(undefined)));
      assert.isTrue(Option.isNone(yield* readOwnerWithRuntimeFile("{not json")));
      assert.isTrue(
        Option.isNone(yield* readOwnerWithRuntimeFile(JSON.stringify({ pid: 0, port: 3790 }))),
      );
    }),
  );
});

describe("DesktopHomeOwner.readHarnessHeadlessAttachment", () => {
  it.effect("accepts a locked local owner only with matching process and credential records", () =>
    withTempHome((userdata) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const startTicks = "1234";
        const secret = "a".repeat(64);
        const runtime = {
          pid: process.pid,
          port: 3790,
          ownerId: "current-owner",
          host: "127.0.0.1",
          origin: "http://127.0.0.1:3790",
          harnessHeadless: true,
          harnessHeadlessStartTicks: startTicks,
        } as const;
        const fileSystem = {
          ...fs,
          readFileString: (path: string, encoding?: string) =>
            path === `/proc/${process.pid}/stat`
              ? Effect.succeed(`${process.pid} (test ) process) S ${"0 ".repeat(18)}${startTicks}`)
              : fs.readFileString(path, encoding),
        } satisfies FileSystem.FileSystem;
        const readAttachment = DesktopHomeOwner.readHarnessHeadlessAttachment().pipe(
          Effect.provideService(FileSystem.FileSystem, fileSystem),
        );
        const runtimePath = `${userdata}/server-runtime.json`;
        const secretPath = `${userdata}/secrets/harness-desktop-bootstrap.bin`;
        yield* fs.makeDirectory(`${userdata}/secrets`);
        yield* fs.writeFileString(runtimePath, JSON.stringify(runtime));
        yield* fs.writeFileString(secretPath, `current-owner:${secret}`);
        assert.isTrue(Option.isNone(yield* readAttachment));

        using lock = new NodeSqlite.DatabaseSync(`${userdata}/server-owner.sqlite`);
        lock.exec("BEGIN EXCLUSIVE;");
        const attached = Option.getOrThrow(yield* readAttachment);
        assert.equal(attached.attachedPid, process.pid);
        assert.equal(attached.httpBaseUrl.href, "http://127.0.0.1:3790/");
        assert.equal(attached.bootstrap.desktopBootstrapSecret, secret);
        assert.deepEqual(
          yield* DesktopHomeOwner.awaitStartupHomeAvailability().pipe(
            Effect.provideService(FileSystem.FileSystem, fileSystem),
          ),
          { _tag: "Attach", port: 3790 },
        );

        for (const invalidRuntime of [
          { ...runtime, harnessHeadless: undefined },
          { ...runtime, host: "0.0.0.0" },
          { ...runtime, origin: "http://192.0.2.50:3790" },
          { ...runtime, harnessHeadlessStartTicks: "4567" },
          { ...runtime, ownerId: "different-owner" },
        ]) {
          yield* fs.writeFileString(runtimePath, JSON.stringify(invalidRuntime));
          assert.isTrue(Option.isNone(yield* readAttachment));
        }
      }),
    ),
  );
});

describe("DesktopHomeOwner.awaitStartupHomeAvailability", () => {
  it.effect("waits for a shutting-down owner to release the lock, then gives up", () =>
    withTempHome((userdata) =>
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const awaitAvailability = DesktopHomeOwner.awaitStartupHomeAvailability().pipe(
          Effect.provideService(FileSystem.FileSystem, {
            ...fs,
            readFileString: () => Effect.succeed(""),
          }),
        );
        assert.deepEqual(yield* awaitAvailability, { _tag: "Free" });

        const lock = new NodeSqlite.DatabaseSync(`${userdata}/server-owner.sqlite`);
        lock.exec("BEGIN EXCLUSIVE;");
        const released = yield* Effect.forkChild(awaitAvailability, { startImmediately: true });
        yield* TestClock.adjust("5 seconds");
        lock.close();
        yield* TestClock.adjust("1 second");
        assert.deepEqual(yield* Fiber.join(released), { _tag: "Free" });

        const held = new NodeSqlite.DatabaseSync(`${userdata}/server-owner.sqlite`);
        held.exec("BEGIN EXCLUSIVE;");
        const owned = yield* Effect.forkChild(awaitAvailability, { startImmediately: true });
        yield* TestClock.adjust("1 minute");
        assert.deepEqual(yield* Fiber.join(owned), { _tag: "Owned" });
        held.close();
      }),
    ),
  );
});
