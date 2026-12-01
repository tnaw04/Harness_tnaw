import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { expandHomePath } from "../os-jank.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import { ProjectResolution, resolveProject, type ThreadTools } from "./thread.ts";

/** Keep existing project selection, and register a Git worktree only on first use. */
export const resolveHarnessProject = Effect.fn("cli.harness.resolveProject")(function* (
  tools: ThreadTools,
  query: string,
) {
  const lookup = yield* Effect.result(resolveProject(tools, query));
  if (lookup._tag === "Success") return lookup.success;
  const notFound = lookup.failure;
  if (notFound._tag !== "ThreadProjectNotFoundError" || query.trim() === "") return yield* notFound;

  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const directory = path.resolve(yield* HostProcess.WorkingDirectory, yield* expandHomePath(query));
  const info = yield* fs.stat(directory).pipe(Effect.orElseSucceed(() => undefined));
  if (info?.type !== "Directory") return yield* notFound;

  const git = yield* VcsProcess.VcsProcess.use((vcs) =>
    vcs.run({
      operation: "cli.harness.resolveProject",
      command: "git",
      args: ["rev-parse", "--show-toplevel"],
      cwd: directory,
      timeoutMs: 5_000,
      allowNonZeroExit: true,
    }),
  ).pipe(
    Effect.provide(VcsProcess.layer),
    Effect.orElseSucceed(() => undefined),
  );
  // Git appends one newline. Preserve whitespace that belongs to the path.
  const root = git?.stdout.replace(/\n$/u, "");
  if (git?.exitCode !== 0 || root === undefined || !path.isAbsolute(root)) return yield* notFound;
  const workspaceRoot = yield* fs.realPath(root).pipe(Effect.mapError(() => notFound));
  // The project API trims workspace paths, which could otherwise register a sibling folder.
  if (workspaceRoot.trim() !== workspaceRoot) return yield* notFound;

  return yield* tools
    .call(
      "t3_project_create",
      { title: path.basename(workspaceRoot).trim() || "project", workspaceRoot },
      ProjectResolution,
    )
    .pipe(
      // Another process may have registered this root, or our reply may have been lost.
      Effect.catch((createError) =>
        Effect.gen(function* () {
          const existing = yield* resolveProject(tools, workspaceRoot).pipe(
            Effect.mapError(() => createError),
          );
          const existingRoot = yield* fs
            .realPath(existing.workspaceRoot)
            .pipe(Effect.mapError(() => createError));
          return existingRoot === workspaceRoot ? existing : yield* createError;
        }),
      ),
    );
});
