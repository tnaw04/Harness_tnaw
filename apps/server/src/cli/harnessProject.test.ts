import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { ProjectCreatePayload, ProjectId } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { resolveHarnessProject } from "./harnessProject.ts";
import { ThreadToolFailedError, type ThreadTools } from "./thread.ts";

const git = Effect.fn("test.harnessProject.git")(function* (
  cwd: string,
  args: ReadonlyArray<string>,
) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner.exitCode(ChildProcess.make("git", args, { cwd }));
  assert.strictEqual(Number(code), 0, `git ${args.join(" ")}`);
});

const setup = Effect.fn("test.harnessProject.setup")(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "t3-harness-project-" });
  const home = yield* fs.realPath(directory);
  const repo = path.join(home, "sample");
  const subdirectory = path.join(repo, "packages", "app");
  const file = path.join(subdirectory, "index.ts");
  yield* fs.makeDirectory(subdirectory, { recursive: true });
  yield* fs.writeFileString(file, "export {};\n");
  yield* git(repo, ["init", "--quiet"]);
  return { home, repo, subdirectory, file };
});

type ListedProject = {
  readonly id: ProjectId;
  readonly title: string;
  readonly workspaceRoot: string;
  readonly archivedAt?: string;
};

const decodeCreate = Schema.decodeUnknownEffect(ProjectCreatePayload);

function projectTools(
  initialProjects: ReadonlyArray<ListedProject> = [],
  beforeCreate: Effect.Effect<void> = Effect.void,
) {
  const projects = [...initialProjects];
  const call: ThreadTools["call"] = (tool, args, schema) =>
    Effect.gen(function* () {
      if (tool === "t3_project_list") {
        return yield* Schema.decodeEffect(schema)({ projects, nextCursor: null }).pipe(
          Effect.orDie,
        );
      }
      assert.strictEqual(tool, "t3_project_create");
      const { title, workspaceRoot } = yield* decodeCreate(args).pipe(Effect.orDie);
      yield* beforeCreate;
      if (projects.some((project) => project.workspaceRoot === workspaceRoot)) {
        return yield* new ThreadToolFailedError({ tool, detail: "Workspace already registered." });
      }
      const project = {
        id: ProjectId.make(`project-${projects.length + 1}`),
        title,
        workspaceRoot,
      };
      projects.push(project);
      return yield* Schema.decodeEffect(schema)(project).pipe(Effect.orDie);
    });
  return { tools: { call }, projects };
}

it.live("registers the enclosing Git root from a subdirectory and reuses the project", () =>
  Effect.gen(function* () {
    const { repo, subdirectory } = yield* setup();
    const { tools, projects } = projectTools();
    const first = yield* resolveHarnessProject(tools, ".").pipe(
      Effect.provideService(HostProcess.WorkingDirectory, subdirectory),
    );
    assert.deepStrictEqual(first, {
      id: ProjectId.make("project-1"),
      title: "sample",
      workspaceRoot: repo,
    });
    assert.deepStrictEqual(yield* resolveHarnessProject(tools, repo), first);
    assert.lengthOf(projects, 1);
  }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
);

it.live("registers a nested Git checkout inside an existing project's checkout", () =>
  Effect.gen(function* () {
    const { repo, subdirectory } = yield* setup();
    yield* git(subdirectory, ["init", "--quiet"]);
    const outer = { id: ProjectId.make("outer"), title: "Outer", workspaceRoot: repo };
    const { tools, projects } = projectTools([outer]);

    const inner = yield* resolveHarnessProject(tools, subdirectory);
    assert.strictEqual(inner.workspaceRoot, subdirectory);
    assert.deepStrictEqual(yield* resolveHarnessProject(tools, subdirectory), inner);
    assert.deepStrictEqual(yield* resolveHarnessProject(tools, outer.id), outer);
    assert.lengthOf(projects, 2);
  }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
);

it.live("registers a linked Git checkout when the main checkout already has a project", () =>
  Effect.gen(function* () {
    const { home, repo } = yield* setup();
    const path = yield* Path.Path;
    const worktree = path.join(home, "worktree");
    yield* git(repo, [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.test",
      "commit",
      "--quiet",
      "--allow-empty",
      "-m",
      "initial",
    ]);
    yield* git(repo, ["worktree", "add", "--quiet", "--detach", worktree]);
    const primary = { id: ProjectId.make("primary"), title: "Main", workspaceRoot: repo };
    const { tools, projects } = projectTools([primary]);

    const linked = yield* resolveHarnessProject(tools, worktree);
    assert.strictEqual(linked.workspaceRoot, worktree);
    assert.deepStrictEqual(yield* resolveHarnessProject(tools, repo), primary);
    assert.lengthOf(projects, 2);
  }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
);

it.live(
  "rejects a non-Git home, a Git repository file, a bare repository, and a missing path",
  () =>
    Effect.gen(function* () {
      const { home, repo, file } = yield* setup();
      const path = yield* Path.Path;
      const bare = path.join(home, "bare.git");
      yield* git(home, ["init", "--quiet", "--bare", bare]);
      const { tools, projects } = projectTools();
      for (const query of ["~", file, bare, path.join(repo, "absent")]) {
        const error = yield* Effect.flip(resolveHarnessProject(tools, query)).pipe(
          Effect.provideService(HostProcess.HomeDirectory, home),
        );
        assert.strictEqual(error._tag, "ThreadProjectNotFoundError", query);
      }
      assert.isEmpty(projects);
    }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
);

it.live(
  "resolves an archived project by its identifier or workspace without creating it again",
  () =>
    Effect.gen(function* () {
      const { repo, subdirectory } = yield* setup();
      const project = { id: ProjectId.make("archived"), title: "Archived", workspaceRoot: repo };
      const { tools, projects } = projectTools([
        { ...project, archivedAt: "2026-01-01T00:00:00Z" },
      ]);
      assert.deepStrictEqual(yield* resolveHarnessProject(tools, project.id), project);
      assert.deepStrictEqual(yield* resolveHarnessProject(tools, subdirectory), project);
      assert.lengthOf(projects, 1);
    }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
);

it.live.runIf(HostProcess.Platform.defaultValue() !== "win32")(
  "does not register a different folder when the server would trim the Git root",
  () =>
    Effect.gen(function* () {
      const { home, repo } = yield* setup();
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const workspaceWithSpace = path.join(home, "sample ");
      yield* fs.makeDirectory(workspaceWithSpace);
      yield* git(workspaceWithSpace, ["init", "--quiet"]);
      const { tools, projects } = projectTools();
      const result = yield* Effect.result(resolveHarnessProject(tools, workspaceWithSpace));
      assert.strictEqual(result._tag, "Failure", `must leave neighboring ${repo} unregistered`);
      assert.isEmpty(projects);
    }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
);

it.live("concurrent first runs reuse the same project when one registration wins", () =>
  Effect.gen(function* () {
    const { repo, subdirectory } = yield* setup();
    const bothAttempts = yield* Deferred.make<void>();
    let attempts = 0;
    const beforeCreate = Effect.gen(function* () {
      attempts++;
      if (attempts === 2) yield* Deferred.succeed(bothAttempts, undefined);
      yield* Deferred.await(bothAttempts);
    });
    const { tools, projects } = projectTools([], beforeCreate);
    const result = yield* Effect.all(
      [resolveHarnessProject(tools, repo), resolveHarnessProject(tools, subdirectory)],
      { concurrency: "unbounded" },
    );
    assert.strictEqual(result[0].id, result[1].id);
    assert.lengthOf(projects, 1);
  }).pipe(Effect.provide(NodeServices.layer), Effect.scoped),
);
