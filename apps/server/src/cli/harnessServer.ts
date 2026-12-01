// @effect-diagnostics nodeBuiltinImport:off -- Start a detached process with private file descriptors instead of terminal streams.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";

import { SERVER_EXIT_CODE_STATE_DIR_OWNED } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import { Command, Flag } from "effect/cli";

import { deriveServerPaths } from "../config.ts";
import { resolveBaseDir } from "../os-jank.ts";
import {
  linuxProcessStartTicks,
  readLiveServerRuntimeState,
  type PersistedServerRuntimeState,
} from "../serverRuntimeState.ts";
import { projectLocationFlags, type CliAuthLocationFlags } from "./config.ts";
import { cliText, reportHarnessError, type HarnessLanguage } from "./harnessLocale.ts";
import { ThreadUsageError } from "./thread.ts";

type HarnessLocation = CliAuthLocationFlags & { readonly lang: HarnessLanguage };

const resolveHarnessPaths = Effect.fn("cli.harness.paths")(function* (flags: HarnessLocation) {
  const env = yield* HostProcess.Environment;
  const path = yield* Path.Path;
  const home = yield* HostProcess.HomeDirectory;
  const dataHome = env.XDG_DATA_HOME?.trim();
  const baseDir = yield* resolveBaseDir(
    Option.getOrUndefined(flags.baseDir)?.trim() ||
      env.T3CODE_HOME?.trim() ||
      path.join(
        dataHome && path.isAbsolute(dataHome) ? dataHome : path.join(home, ".local/share"),
        "harness-tnaw",
      ),
  );
  return { baseDir, ...(yield* deriveServerPaths(baseDir, undefined)) };
});

const isHarnessProcess = Effect.fn("cli.harness.isOwnedProcess")(function* (
  state: PersistedServerRuntimeState,
) {
  if (state.harnessHeadless !== true || !state.ownerId || !state.harnessHeadlessStartTicks)
    return false;
  return (yield* linuxProcessStartTicks(state.pid)) === state.harnessHeadlessStartTicks;
});

const readHarnessRuntime = Effect.fn("cli.harness.readRuntime")(function* (statePath: string) {
  const state = yield* readLiveServerRuntimeState(statePath);
  if (
    Option.isSome(state) &&
    state.value.harnessHeadless === true &&
    !(yield* isHarnessProcess(state.value))
  ) {
    return Option.none<PersistedServerRuntimeState>();
  }
  return state;
});

const startDetached = Effect.fn("cli.harness.startDetached")(function* (
  baseDir: string,
  logFile: string,
  startFailure: ThreadUsageError,
) {
  const env = { ...(yield* HostProcess.Environment) };
  delete env.T3CODE_BOOTSTRAP_FD;
  const executable = yield* HostProcess.ExecutablePath;
  const args = (yield* HostProcess.IsExecutable) ? [] : [(yield* HostProcess.Arguments)[1]!];
  return yield* Effect.try({
    try: () => {
      const output = NodeFS.openSync(
        logFile,
        NodeFS.constants.O_WRONLY |
          NodeFS.constants.O_CREAT |
          NodeFS.constants.O_APPEND |
          NodeFS.constants.O_NOFOLLOW,
        0o600,
      );
      try {
        const child = NodeChildProcess.spawn(
          executable,
          [...args, "__harness-server", "--base-dir", baseDir],
          {
            cwd: baseDir,
            detached: true,
            env,
            stdio: ["ignore", output, output],
          },
        );
        let spawnError: Error | undefined;
        child.on("error", (error) => {
          spawnError = error;
        });
        child.unref();
        return { child, getSpawnError: () => spawnError };
      } finally {
        NodeFS.closeSync(output);
      }
    },
    catch: () => startFailure,
  });
});

export const ensureHarnessServer = Effect.fn("cli.harness.ensureServer")(function* <
  Flags extends HarnessLocation,
>(flags: Flags) {
  const paths = yield* resolveHarnessPaths(flags);
  const resolvedFlags = { ...flags, baseDir: Option.some(paths.baseDir) };
  if (Option.isSome(yield* readHarnessRuntime(paths.serverRuntimeStatePath))) return resolvedFlags;

  const platform = yield* HostProcess.Platform;
  const env = yield* HostProcess.Environment;
  if (platform !== "linux" || env.APPIMAGE) {
    return yield* new ThreadUsageError({
      detail: cliText(
        flags.lang,
        "Hãy cài bản Harness CLI độc lập trên Linux để chạy từ terminal, hoặc mở ứng dụng Harness.",
        "Install the standalone Harness CLI on Linux to run from the terminal, or open the Harness app.",
      ),
    });
  }
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const logFile = path.join(paths.logsDir, "harness-server.log");
  const startFailure = new ThreadUsageError({
    detail: cliText(
      flags.lang,
      `Không thể khởi động server Harness. Xem log tại ${logFile}.`,
      `Could not start the Harness server. See ${logFile}.`,
    ),
  });
  yield* fs.makeDirectory(paths.logsDir, { recursive: true, mode: 0o700 });
  const { child, getSpawnError } = yield* startDetached(paths.baseDir, logFile, startFailure);
  // The server's lifetime lock arbitrates concurrent launches for the same profile.
  const ready = yield* Effect.gen(function* () {
    while (true) {
      if (Option.isSome(yield* readHarnessRuntime(paths.serverRuntimeStatePath))) return;
      if (
        getSpawnError() ||
        child.signalCode ||
        (child.exitCode !== null && child.exitCode !== SERVER_EXIT_CODE_STATE_DIR_OWNED)
      ) {
        return yield* startFailure;
      }
      yield* Effect.sleep("100 millis");
    }
  }).pipe(Effect.timeoutOption("45 seconds"));
  if (Option.isNone(ready)) {
    child.kill("SIGTERM");
    return yield* startFailure;
  }
  return resolvedFlags;
});

const serverFlags = {
  ...projectLocationFlags,
  lang: Flag.Literals("lang", ["vi", "en"]).pipe(Flag.withDefault("vi")),
};

const serverStatus = Command.make("status", serverFlags).pipe(
  Command.withDescription("Xem trạng thái server. Show server status."),
  Command.withHandler((flags) =>
    Effect.gen(function* () {
      const paths = yield* resolveHarnessPaths(flags);
      const state = yield* readHarnessRuntime(paths.serverRuntimeStatePath);
      if (Option.isNone(state)) {
        return yield* Console.log(
          cliText(
            flags.lang,
            `Server Harness đang dừng (${paths.baseDir}).`,
            `Harness server is stopped (${paths.baseDir}).`,
          ),
        );
      }
      const { pid, origin, harnessHeadless } = state.value;
      const source = harnessHeadless ? "CLI" : cliText(flags.lang, "bên ngoài", "external");
      yield* Console.log(
        cliText(
          flags.lang,
          `Server Harness đang chạy (${source}, PID ${pid}, ${origin}).`,
          `Harness server is running (${source}, PID ${pid}, ${origin}).`,
        ),
      );
    }).pipe(Effect.tapError((error) => reportHarnessError(error, flags.lang))),
  ),
);

const serverStop = Command.make("stop", serverFlags).pipe(
  Command.withDescription("Dừng server do CLI mở. Stop the server started by the CLI."),
  Command.withHandler((flags) =>
    Effect.gen(function* () {
      const paths = yield* resolveHarnessPaths(flags);
      const state = yield* readHarnessRuntime(paths.serverRuntimeStatePath);
      if (Option.isNone(state)) {
        return yield* Console.log(
          cliText(flags.lang, "Server Harness đã dừng.", "Harness server is already stopped."),
        );
      }
      if (!(yield* isHarnessProcess(state.value))) {
        return yield* new ThreadUsageError({
          detail: cliText(
            flags.lang,
            "Server này do desktop hoặc dịch vụ khác quản lý. Hãy dừng từ nơi đã mở server.",
            "This server is managed by the desktop app or another service. Stop it from the launcher that started it.",
          ),
        });
      }
      const { pid, ownerId } = state.value;
      const stopFailure = new ThreadUsageError({
        detail: cliText(
          flags.lang,
          `Không thể dừng server Harness (PID ${pid}).`,
          `Could not stop the Harness server (PID ${pid}).`,
        ),
      });
      yield* Effect.try({
        try: () => {
          try {
            process.kill(pid, "SIGTERM");
          } catch (error) {
            if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) throw error;
          }
        },
        catch: () => stopFailure,
      });
      const stopped = yield* Effect.gen(function* () {
        while (true) {
          const current = yield* readHarnessRuntime(paths.serverRuntimeStatePath);
          if (Option.isNone(current) || current.value.ownerId !== ownerId) return;
          yield* Effect.sleep("100 millis");
        }
      }).pipe(Effect.timeoutOption("15 seconds"));
      if (Option.isNone(stopped)) return yield* stopFailure;
      yield* Console.log(
        cliText(flags.lang, "Đã dừng server Harness.", "Stopped the Harness server."),
      );
    }).pipe(Effect.tapError((error) => reportHarnessError(error, flags.lang))),
  ),
);

export const harnessServerCommand = Command.make("server").pipe(
  Command.withDescription("Quản lý server Harness cục bộ. Manage the local Harness server."),
  Command.withSubcommands([serverStatus, serverStop]),
);
