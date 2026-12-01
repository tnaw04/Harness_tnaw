import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import { expandHomePath } from "../os-jank.ts";
import * as VcsProcess from "../vcs/VcsProcess.ts";
import {
  listAllProjects,
  ProjectResolution,
  resolveListedProject,
  ThreadProjectNotFoundError,
  type ThreadTools,
} from "./thread.ts";

/** A directory inside a Git checkout resolves to that checkout's own project. */
export const resolveHarnessProject = Effect.fn("cli.harness.resolveProject")(function* (
  tools: ThreadTools,
  query: string,
) {
  const projects = yield* listAllProjects(tools);
  const byId = projects.find((project) => project.id === query);
  if (byId !== undefined) return byId;

  const path = yield* Path.Path;
  const fs = yield* FileSystem.FileSystem;
  const directory = path.resolve(yield* HostProcess.WorkingDirectory, yield* expandHomePath(query));
  const info = yield* fs.stat(directory).pipe(Effect.orElseSucceed(() => undefined));
  if (info?.type !== "Directory" || query.trim() === "")
    return yield* resolveListedProject(projects, query);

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
  if (git?.exitCode !== 0 || root === undefined || !path.isAbsolute(root))
    return yield* resolveListedProject(projects, query);
  const notFound = new ThreadProjectNotFoundError({ identifier: query });
  const workspaceRoot = yield* fs.realPath(root).pipe(Effect.mapError(() => notFound));
  const findAtRoot = (entries: ReadonlyArray<typeof ProjectResolution.Type>) =>
    Effect.findFirst(entries, (entry) =>
      fs.realPath(entry.workspaceRoot).pipe(
        Effect.orElseSucceed(() => entry.workspaceRoot),
        Effect.map((entryRoot) => entryRoot === workspaceRoot),
      ),
    ).pipe(Effect.map(Option.getOrUndefined));
  const existing = yield* findAtRoot(projects);
  if (existing !== undefined) return existing;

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
        listAllProjects(tools).pipe(
          Effect.mapError(() => createError),
          Effect.flatMap(findAtRoot),
          Effect.filterOrFail(
            (registered) => registered !== undefined,
            () => createError,
          ),
        ),
      ),
    );
});
