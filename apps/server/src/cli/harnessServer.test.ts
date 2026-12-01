import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as TestConsole from "effect/testing/TestConsole";
import { Command } from "effect/cli";

import {
  makePersistedServerRuntimeState,
  persistServerRuntimeState,
} from "../serverRuntimeState.ts";
import { harnessServerCommand } from "./harnessServer.ts";

const run = Command.runWith(harnessServerCommand, { version: "0.0.0" });

it.effect("reports an unopened profile without creating it", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    const data = `${root}/harness-tnaw`;
    yield* run(["status", "--lang", "en"]).pipe(
      Effect.provideService(HostProcess.Environment, { XDG_DATA_HOME: root }),
    );
    expect(yield* TestConsole.logLines).toEqual([`Harness server is stopped (${data}).`]);
    expect(yield* fs.exists(data)).toBe(false);
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("refuses to stop a server owned by desktop", () =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const root = yield* fs.makeTempDirectoryScoped();
    yield* fs.makeDirectory(`${root}/userdata`);
    yield* persistServerRuntimeState({
      path: `${root}/userdata/server-runtime.json`,
      state: yield* makePersistedServerRuntimeState({
        config: { host: "127.0.0.1", devUrl: undefined },
        port: 3021,
      }),
    });
    const args = ["--base-dir", root, "--lang", "en"];
    yield* run(["status", ...args]);
    yield* Effect.flip(run(["stop", ...args]));
    expect(yield* TestConsole.logLines).toEqual([
      `Harness server is running (external, PID ${process.pid}, http://127.0.0.1:3021).`,
    ]);
    expect(yield* fs.exists(`${root}/userdata/server-runtime.json`)).toBe(true);
  }).pipe(Effect.provide(NodeServices.layer)),
);
