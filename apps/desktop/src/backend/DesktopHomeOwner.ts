// @effect-diagnostics nodeBuiltinImport:off - Probes the server's native SQLite ownership lock.
import * as NodeSqlite from "node:sqlite";

import { HARNESS_DESKTOP_BOOTSTRAP_SECRET_NAME } from "@t3tools/shared/desktopBootstrapToken";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { msg } from "gt-i18n";

import * as DesktopEnvironment from "../app/DesktopEnvironment.ts";
import { m } from "../i18n/messages.ts";
import {
  BACKEND_QUIT_STOP_TIMEOUT,
  type DesktopBackendAttachedConfig,
} from "./DesktopBackendManager.ts";

// The fields of the server's `server-runtime.json` that identify the owner of a T3 home.
const HomeOwnerRuntimeState = Schema.Struct({
  pid: Schema.Int,
  port: Schema.Int,
  ownerId: Schema.optional(Schema.String),
  host: Schema.optional(Schema.String),
  origin: Schema.optional(Schema.String),
  harnessHeadless: Schema.optional(Schema.Literal(true)),
  harnessHeadlessStartTicks: Schema.optional(Schema.String),
  serviceManaged: Schema.optional(Schema.Boolean),
  serverVersion: Schema.optional(Schema.String),
});
export type HomeOwner = typeof HomeOwnerRuntimeState.Type;

const decodeHomeOwner = Schema.decodeUnknownOption(Schema.fromJsonString(HomeOwnerRuntimeState));

/** Signal 0 only probes existence; EPERM still means alive. */
const isProcessAlive = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error instanceof Error && "code" in error && error.code === "EPERM";
  }
};

/**
 * Whether a server holds the T3 home's ownership lock (an exclusive transaction on
 * `server-owner.sqlite`). A read-only read is refused with SQLITE_BUSY only while it is held.
 */
const isHomeOwnershipLocked = Effect.fn("DesktopHomeOwner.isHomeOwnershipLocked")(function* () {
  const path = yield* Path.Path;
  const { stateDir } = yield* DesktopEnvironment.DesktopEnvironment;
  const lockPath = path.join(stateDir, "server-owner.sqlite");
  return yield* Effect.sync(() => {
    try {
      const db = new NodeSqlite.DatabaseSync(lockPath, { readOnly: true });
      try {
        db.exec("PRAGMA busy_timeout = 0");
        db.prepare("SELECT count(*) FROM sqlite_master").get();
        return false;
      } finally {
        db.close();
      }
    } catch (cause) {
      // Anything but SQLITE_BUSY (a missing file included) leaves the decision to the backend.
      return cause instanceof Error && "errcode" in cause && cause.errcode === 5;
    }
  });
});

// A quitting app's backend holds the lock until it exits, which can outlast the relaunch of an update.
const HOME_OWNERSHIP_RELEASE_GRACE = Duration.sum(BACKEND_QUIT_STOP_TIMEOUT, Duration.seconds(3));
const HOME_OWNERSHIP_RELEASE_POLL_INTERVAL = Duration.millis(250);

/** The live server recorded as owning the desktop's T3 home. Only call once the ownership lock is known held: a live PID alone may be reused. */
export const readLiveHomeOwner = Effect.fn("DesktopHomeOwner.readLiveHomeOwner")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { stateDir } = yield* DesktopEnvironment.DesktopEnvironment;
  const raw = yield* fs
    .readFileString(path.join(stateDir, "server-runtime.json"))
    .pipe(Effect.option);
  return Option.flatMap(raw, decodeHomeOwner).pipe(
    Option.filter((owner) => isProcessAlive(owner.pid)),
  );
});

export const readHarnessHeadlessAttachment = Effect.fn("DesktopHomeOwner.readHarnessHeadlessAttachment")(
  function* () {
    const { platform, stateDir } = yield* DesktopEnvironment.DesktopEnvironment;
    if (platform !== "linux") return Option.none<DesktopBackendAttachedConfig>();

    const recorded = yield* readLiveHomeOwner();
    if (Option.isNone(recorded)) return Option.none<DesktopBackendAttachedConfig>();
    const { ownerId, host, origin, port, pid, harnessHeadless, harnessHeadlessStartTicks } = recorded.value;
    if (
      harnessHeadless !== true ||
      !ownerId ||
      host !== "127.0.0.1" ||
      port < 1 ||
      port > 65535 ||
      origin !== `http://127.0.0.1:${port}` ||
      harnessHeadlessStartTicks === undefined ||
      (yield* HostProcess.linuxProcessStartTicks(pid)) !== harnessHeadlessStartTicks ||
      !(yield* isHomeOwnershipLocked())
    ) {
      return Option.none<DesktopBackendAttachedConfig>();
    }

    const path = yield* Path.Path;
    const fs = yield* FileSystem.FileSystem;
    const raw = yield* fs
      .readFileString(path.join(stateDir, "secrets", `${HARNESS_DESKTOP_BOOTSTRAP_SECRET_NAME}.bin`))
      .pipe(Effect.orElseSucceed(() => ""));
    const prefix = `${ownerId}:`;
    if (!raw.startsWith(prefix)) return Option.none<DesktopBackendAttachedConfig>();
    const secret = raw.slice(prefix.length);
    if (!/^[a-f0-9]{64}$/.test(secret)) return Option.none<DesktopBackendAttachedConfig>();

    return Option.some({
      attachedPid: pid,
      httpBaseUrl: new URL(origin),
      bootstrap: { desktopBootstrapToken: "", desktopBootstrapSecret: secret },
      preflightFailure: Option.none(),
    } satisfies DesktopBackendAttachedConfig);
  },
);

export const awaitStartupHomeAvailability = Effect.fn("DesktopHomeOwner.awaitStartupHomeAvailability")(
  function* () {
    while (yield* isHomeOwnershipLocked()) {
      const attachment = yield* readHarnessHeadlessAttachment();
      if (Option.isSome(attachment)) return { _tag: "Attach", port: Number(attachment.value.httpBaseUrl.port || "80") } as const;
      yield* Effect.sleep(HOME_OWNERSHIP_RELEASE_POLL_INTERVAL);
    }
    return { _tag: "Free" } as const;
  },
  Effect.timeoutOrElse({
    duration: HOME_OWNERSHIP_RELEASE_GRACE,
    orElse: () => Effect.succeed({ _tag: "Owned" } as const),
  }),
);

export const homeOwnedMessage = (owner: Option.Option<HomeOwner>): string =>
  Option.match(owner, {
    onNone: () =>
      m(
        msg(
          "Another T3 Code server, such as the background service, is using this data directory, or an older background service is set up for it. Stop that server or try `t3 update`. If the older launcher cannot update, run `t3 service uninstall` and optionally reinstall with `t3 service install` from a current CLI. Use `npx t3@latest` if `t3` is missing or outdated, and pass `--base-dir` with the service's T3 home to each command. Then reopen T3 Code. You can also set a separate T3CODE_HOME and pair with the running server.",
        ),
      ),
    onSome: (owner) => {
      const variables = {
        pid: String(owner.pid),
        port: String(owner.port),
        version: owner.serverVersion ?? "",
      };
      if (owner.serviceManaged) {
        return owner.serverVersion
          ? m(
              msg(
                "The T3 Code background service is using this T3 home (PID {pid}, port {port}, version {version}). Stop it with `t3 service uninstall`, passing `--base-dir` with this T3 home, and reopen T3 Code. You can also set a separate T3CODE_HOME and pair with the running server.",
              ),
              variables,
            )
          : m(
              msg(
                "The T3 Code background service is using this T3 home (PID {pid}, port {port}). Stop it with `t3 service uninstall`, passing `--base-dir` with this T3 home, and reopen T3 Code. You can also set a separate T3CODE_HOME and pair with the running server.",
              ),
              variables,
            );
      }
      return owner.serverVersion
        ? m(
            msg(
              "Another T3 Code server (for example `t3 serve`, or one started over SSH) is using this T3 home (PID {pid}, port {port}, version {version}). If a T3 Code app on another machine started it over SSH, that app restarts it: remove or disconnect that SSH environment there, or quit that app. Then stop the server, and reopen T3 Code. You can also set a separate T3CODE_HOME and pair with the running server.",
            ),
            variables,
          )
        : m(
            msg(
              "Another T3 Code server (for example `t3 serve`, or one started over SSH) is using this T3 home (PID {pid}, port {port}). If a T3 Code app on another machine started it over SSH, that app restarts it: remove or disconnect that SSH environment there, or quit that app. Then stop the server, and reopen T3 Code. You can also set a separate T3CODE_HOME and pair with the running server.",
            ),
            variables,
          );
    },
  });
