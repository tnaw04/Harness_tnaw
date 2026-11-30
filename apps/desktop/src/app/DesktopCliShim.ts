import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Random from "effect/Random";

import * as DesktopEnvironment from "./DesktopEnvironment.ts";
import { makeComponentLogger } from "./DesktopObservability.ts";

// AppImage mounts change each run; the launcher must mount the image itself.
const { logInfo, logWarning } = makeComponentLogger("desktop-cli-shim");

export const MARKER = "Written by T3 Code: runs the desktop app's bundled t3 CLI.";
const HARNESS_MARKER = "Written by Harness_tnaw: runs the desktop app's bundled harness CLI.";

const SERVER_ENTRY = "apps/server/dist/bin.mjs";

const shellWord = (value: string) => `'${value.replaceAll("'", `'"'"'`)}'`;
/** cmd.exe expands `%` even inside quotes; Windows paths cannot contain `"`. */
const cmdText = (value: string) => value.replaceAll("%", "%%");
const cmdWord = (value: string) => `"${cmdText(value)}"`;

const MOVED = "T3 Code has moved or been removed. Open the app once to update this command.";
const HARNESS_MOVED =
  "Đã di chuyển hoặc xóa Harness_tnaw. Mở ứng dụng để cập nhật lệnh. Harness_tnaw moved or was removed. Open the app to update the command.";

const posixHeader = (marker: string, shimPath: string) => [
  "#!/bin/sh",
  `# ${marker}`,
  `export T3CODE_CLI_PATH=${shellWord(shimPath)}`,
];

export type CliShimTarget =
  | {
      readonly kind: "appimage";
      readonly appImage: string;
      readonly executableName: string;
      readonly command?: "harness";
    }
  | { readonly kind: "direct"; readonly executable: string; readonly entry: string }
  | { readonly kind: "windows"; readonly executable: string; readonly entry: string };

/** Embed this install's home and executable path so `sudo`, which clears the environment, uses the same install. */
export const renderCliShim = (input: {
  readonly target: CliShimTarget;
  readonly shimPath: string;
  readonly t3Home: string;
}) => {
  const { target } = input;
  if (target.kind === "windows") {
    const utf8 = [target.executable, target.entry, input.shimPath, input.t3Home].some((value) =>
      [...value].some((character) => character.codePointAt(0)! > 0x7f),
    );
    const restore = utf8 ? ["chcp %t3_codepage% >nul"] : [];
    return [
      "@echo off",
      `rem ${MARKER}`,
      // Delayed expansion would rewrite `!name!` in paths and arguments.
      "setlocal EnableExtensions DisableDelayedExpansion",
      // Ctrl-C skips codepage restoration, so switch to UTF-8 only for non-ASCII install paths.
      ...(utf8
        ? [
            `for /f "tokens=2 delims=:." %%c in ('chcp') do set "t3_codepage=%%c"`,
            "chcp 65001 >nul",
          ]
        : []),
      `set "T3CODE_CLI_PATH=${cmdText(input.shimPath)}"`,
      `if not defined T3CODE_HOME set "T3CODE_HOME=${cmdText(input.t3Home)}"`,
      'set "ELECTRON_RUN_AS_NODE=1"',
      // Electron's Windows executable starts without stdin; this tells the CLI to reopen the console.
      'set "T3CODE_DESKTOP_CLI_LAUNCHER=1"',
      // A goto, not a parenthesized block: "Program Files (x86)" would close the block early.
      `if exist ${cmdWord(target.executable)} goto run`,
      ...restore,
      `echo ${MOVED} 1>&2`,
      "exit /b 127",
      ":run",
      `${cmdWord(target.executable)} ${cmdWord(target.entry)} %*`,
      'set "t3_exit=%ERRORLEVEL%"',
      ...restore,
      "exit /b %t3_exit%",
      "",
    ].join("\r\n");
  }
  const harness = target.kind === "appimage" && target.command === "harness";
  const header = [
    ...posixHeader(harness ? HARNESS_MARKER : MARKER, input.shimPath),
    `home=${shellWord(input.t3Home)}`,
    // The terminal may have T3CODE_HOME set for a different T3 Code install.
    harness ? 'export T3CODE_HOME="$home"' : 'export T3CODE_HOME="${T3CODE_HOME:-$home}"',
    "export ELECTRON_RUN_AS_NODE=1",
    `app=${shellWord(target.kind === "appimage" ? target.appImage : target.executable)}`,
    'if [ ! -x "$app" ]; then',
    `  echo "${harness ? HARNESS_MOVED : MOVED}" >&2`,
    "  exit 127",
    "fi",
  ];
  if (target.kind === "direct") {
    return [...header, `exec "$app" ${shellWord(target.entry)} "$@"`, ""].join("\n");
  }
  const command = harness ? " __harness" : "";
  const openError = harness ? "Không mở được $app. Could not open $app." : "Could not open $app.";
  return [
    ...header,
    // Extract-and-run would make the runtime start the app instead of mounting it.
    "unset APPIMAGE_EXTRACT_AND_RUN",
    // Its own session keeps a group signal (Ctrl-C, SSH hangup) from unmounting it under the
    // running server; the traps unmount it after. Without setsid the extract fallback runs.
    "work=$(mktemp -d) || exit 1",
    'setsid "$app" --appimage-mount >"$work/mount" 2>/dev/null &',
    "mounter=$!",
    `trap 'kill "$mounter" 2>/dev/null; rm -rf "$work"' EXIT`,
    "trap 'exit 130' INT TERM HUP",
    "mount=",
    'while kill -0 "$mounter" 2>/dev/null; do',
    '  mount=$(head -n 1 "$work/mount")',
    '  [ -d "$mount" ] && break',
    "  mount=",
    "  sleep 0.05",
    "done",
    // Without FUSE the runtime cannot mount (it prints why and exits); extracting the image still works.
    'if [ -z "$mount" ]; then',
    `  (cd "$work" && "$app" --appimage-extract >/dev/null) || { echo "${openError}" >&2; exit 1; }`,
    '  mount="$work/squashfs-root"',
    "fi",
    // The runtime sets this when it launches the app; the CLI skips its path-keyed compile cache on it.
    'export APPIMAGE="$app"',
    `"$mount/${target.executableName}" "$mount/resources/app.asar/${SERVER_ENTRY}"${command} "$@"`,
    "",
  ].join("\n");
};

export const launcherPath = (environment: DesktopEnvironment.DesktopEnvironment["Service"]) =>
  environment.path.join(
    environment.baseDir,
    "bin",
    environment.platform === "win32" ? "t3.cmd" : "t3",
  );

const installHarness = Effect.fn("desktop.cliShim.installHarness")((
  environment: DesktopEnvironment.DesktopEnvironment["Service"],
  target: Extract<CliShimTarget, { kind: "appimage" }>,
) => {
  const { baseDir, path } = environment;
  const bin = path.join(baseDir, "bin");
  const shimPath = path.join(bin, "harness");
  const ownershipHeader = `${posixHeader(HARNESS_MARKER, shimPath).join("\n")}\n`;
  const content = renderCliShim({
    target: { ...target, command: "harness" },
    shimPath,
    t3Home: baseDir,
  });
  const leaveExisting = logWarning("leaving a harness launcher this profile did not write", {
    shimPath,
  });

  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const existing = yield* fs.lstat(shimPath).pipe(
      Effect.asSome,
      Effect.catchIf(
        (error) => error.reason._tag === "NotFound",
        () => Effect.succeedNone,
      ),
    );
    if (Option.isSome(existing)) {
      const info = existing.value;
      if (info.type !== "File" || Number(info.size) > 16_384) return yield* leaveExisting;
      const current = yield* fs.readFileString(shimPath);
      if (!current.startsWith(ownershipHeader)) return yield* leaveExisting;
      if (current === content) return;
    }

    yield* fs.makeDirectory(bin, { recursive: true });
    const temporary = yield* fs.makeTempDirectoryScoped({ directory: bin, prefix: ".harness-" });
    const staging = path.join(temporary, "harness");
    yield* fs.writeFileString(staging, content, { mode: 0o755 });
    if (Option.isNone(existing)) {
      // A command created after the probe still owns its name.
      yield* fs.link(staging, shimPath);
    } else {
      const latest = yield* fs.lstat(shimPath);
      const previous = existing.value;
      if (
        latest.type !== "File" ||
        latest.dev !== previous.dev ||
        Option.getOrUndefined(latest.ino) !== Option.getOrUndefined(previous.ino)
      ) {
        return yield* leaveExisting;
      }
      yield* fs.rename(staging, shimPath);
    }
    yield* logInfo("installed harness launcher", { shimPath });
  }).pipe(
    Effect.scoped,
    Effect.catchCause((cause) =>
      logWarning("could not install harness launcher", { shimPath, cause: Cause.pretty(cause) }),
    ),
  );
});

export const install = Effect.gen(function* () {
  const environment = yield* DesktopEnvironment.DesktopEnvironment;
  if (!environment.isPackaged) return Option.none<string>();
  const fs = yield* FileSystem.FileSystem;
  const path = environment.path;
  const windows = environment.platform === "win32";
  const shimPath = launcherPath(environment);
  const entry = path.join(environment.serverRoot, SERVER_ENTRY);
  const target: CliShimTarget = windows
    ? { kind: "windows", executable: process.execPath, entry }
    : Option.match(environment.appImagePath, {
        onSome: (appImage) => ({
          kind: "appimage" as const,
          appImage,
          executableName: path.basename(process.execPath),
        }),
        onNone: () => ({ kind: "direct" as const, executable: process.execPath, entry }),
      });
  if (environment.platform === "linux" && target.kind === "appimage") {
    yield* installHarness(environment, target);
  }
  const content = renderCliShim({ target, shimPath, t3Home: environment.baseDir });

  return yield* Effect.gen(function* () {
    const existing = yield* fs.readFileString(shimPath).pipe(Effect.option);
    if (Option.isSome(existing) && !existing.value.includes(MARKER)) {
      yield* logWarning("leaving a t3 launcher the app did not write", { shimPath });
      return Option.none<string>();
    }
    if (Option.getOrUndefined(existing) !== content) {
      yield* fs.makeDirectory(path.dirname(shimPath), { recursive: true });
      // Unique per call: backend startup and the first-launch command install can race here.
      const staging = `${shimPath}.${process.pid}.${yield* Random.nextIntBetween(0, 0xffffff)}.tmp`;
      yield* fs.writeFileString(staging, content, { mode: 0o755 });
      yield* fs.rename(staging, shimPath);
      yield* logInfo("installed t3 launcher", { shimPath });
    }
    return Option.some(shimPath);
  }).pipe(
    Effect.catchCause((cause) =>
      logWarning("could not install t3 launcher", { shimPath, cause: Cause.pretty(cause) }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
    Effect.withSpan("desktop.cliShim.install"),
  );
});
