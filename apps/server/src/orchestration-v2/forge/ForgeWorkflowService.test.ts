import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  type CommandId,
  DEFAULT_SERVER_SETTINGS,
  EventId,
  ForgeWorkflowStepId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  RunId,
  type ThreadId,
  type OrchestrationV2ThreadShell,
  type OrchestrationV2RunStatus,
  type OrchestrationV2Run,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as SqlClient from "effect/sql/SqlClient";

import * as SqlitePersistence from "../../persistence/Sqlite.ts";
import * as ProviderRegistry from "../../provider/ProviderRegistry.ts";
import * as Settings from "../../serverSettings.ts";
import * as Assignments from "./ForgeAssignmentService.ts";
import * as ThreadLaunch from "../ThreadLaunchService.ts";
import {
  OrchestratorCommandPreviouslyRejectedError,
  OrchestratorProjectionError,
} from "../Orchestrator.ts";
import * as ProjectStore from "../ProjectStore.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";
import * as ForgeTeam from "./ForgeTeamService.ts";
import * as Workflows from "./ForgeWorkflowService.ts";
import * as WorkflowRuns from "./ForgeWorkflowRunService.ts";

const at = "2026-11-30T02:00:00.000Z";
const instanceId = ProviderInstanceId.make("codex");
const provider = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: null,
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: at,
  models: [{ slug: "gpt-5.4", name: "GPT-5.4", capabilities: null, isCustom: false }],
  slashCommands: [],
  skills: [],
} satisfies ServerProvider;

const layer = Layer.merge(
  ProjectStore.layer.pipe(Layer.provideMerge(SqlitePersistence.layerMemory)),
  NodeCrypto.layer,
);
const providers = Layer.merge(
  Layer.mock(ProviderRegistry.ProviderRegistry)({ getProviders: Effect.succeed([provider]) }),
  Layer.mock(ThreadManagement.ThreadManagementService)({
    isProviderInstanceEnabledForProject: () => Effect.succeed(true),
  }),
);

const addProject = Effect.fn("test.addForgeProject")(function* (id: string) {
  const projects = yield* ProjectStore.ProjectStoreV2;
  const projectId = ProjectId.make(id);
  yield* projects.apply({
    sequence: 1,
    eventId: EventId.make(`event-${id}`),
    aggregateKind: "project",
    aggregateId: projectId,
    occurredAt: at,
    commandId: null,
    causationEventId: null,
    correlationId: null,
    metadata: {},
    type: "project.created",
    payload: {
      projectId,
      title: id,
      workspaceRoot: `/tmp/${id}`,
      defaultModelSelection: null,
      scripts: [],
      createdAt: at,
      updatedAt: at,
    },
  });
  return projectId;
});

const draft = {
  name: "Bot rèn",
  roleLabel: "Triển khai",
  instructions: "Giữ diff gọn",
  spriteId: "iron" as const,
  modelSelection: { instanceId, model: "gpt-5.4" },
};

it.layer(Layer.merge(layer, providers))("ForgeWorkflowService", (it) => {
  it.effect("stores ordered steps, checks revision, and previews the current recipients", () =>
    Effect.gen(function* () {
      const projectId = yield* addProject("workflow-owned");
      const otherProjectId = yield* addProject("workflow-other");
      const team = yield* ForgeTeam.make;
      const writer = yield* team.upsertMember({ projectId, ...draft });
      const reviewer = yield* team.upsertMember({ projectId, ...draft, name: "Bot duyệt" });
      const outsider = yield* team.upsertMember({ projectId: otherProjectId, ...draft });
      const steps = [
        {
          id: ForgeWorkflowStepId.make("build"),
          name: "Thực hiện",
          memberId: writer.id,
          instructions: "Tạo diff",
          transition: "manual" as const,
        },
        {
          id: ForgeWorkflowStepId.make("review"),
          name: "Duyệt",
          memberId: reviewer.id,
          instructions: "Kiểm tra diff",
          transition: "automatic" as const,
        },
      ];
      const workflows = yield* Workflows.make;
      const saved = yield* workflows.save({ projectId, name: "Thay đổi nhỏ", steps });
      assert.strictEqual(saved.revision, 1);
      const reopened = yield* Workflows.make;
      assert.deepStrictEqual((yield* reopened.list(projectId))[0], saved);
      assert.deepStrictEqual(yield* reopened.list(otherProjectId), []);

      const snapshot = yield* reopened.preview({ projectId, id: saved.id, expectedRevision: 1 });
      assert.deepStrictEqual(
        snapshot.recipients.map((member) => member.id),
        [writer.id, reviewer.id],
      );
      assert.strictEqual(snapshot.workflow.steps[0]?.transition, "manual");
      const revision = yield* reopened.save({
        projectId,
        id: saved.id,
        expectedRevision: 1,
        name: saved.name,
        steps: steps.toReversed(),
      });
      assert.strictEqual(revision.revision, 2);
      assert.deepStrictEqual(
        revision.steps.map((step) => step.id),
        steps.toReversed().map((step) => step.id),
      );
      assert.deepStrictEqual(snapshot.workflow.steps, steps);
      const conflict = yield* reopened
        .preview({ projectId, id: saved.id, expectedRevision: 1 })
        .pipe(Effect.flip);
      assert.strictEqual(conflict.code, "workflow_revision_conflict");

      yield* team.archiveMember({ projectId, id: writer.id, expectedRevision: writer.revision });
      const archived = yield* reopened
        .preview({ projectId, id: saved.id, expectedRevision: 2 })
        .pipe(Effect.flip);
      assert.strictEqual(archived.code, "member_archived");
      const foreign = yield* reopened
        .save({
          projectId,
          name: "Sai dự án",
          steps: [{ ...steps[0]!, memberId: outsider.id }],
        })
        .pipe(Effect.flip);
      assert.strictEqual(foreign.code, "member_not_found");
    }),
  );
});

const runSettings = Layer.mock(Settings.ServerSettingsService)({
  getSettings: Effect.succeed(DEFAULT_SERVER_SETTINGS),
});

const workflowFixture = Effect.fn("test.forgeWorkflowFixture")(function* (
  transition: "manual" | "automatic",
) {
  const projectId = yield* addProject("workflow-run");
  const team = yield* ForgeTeam.make;
  const writer = yield* team.upsertMember({ projectId, ...draft });
  const reviewer = yield* team.upsertMember({ projectId, ...draft, name: "Reviewer" });
  const template = yield* Workflows.make;
  const steps = [
    {
      id: ForgeWorkflowStepId.make("build"),
      name: "Build",
      memberId: writer.id,
      instructions: "Implement the change.",
      transition,
    },
    {
      id: ForgeWorkflowStepId.make("review"),
      name: "Review",
      memberId: reviewer.id,
      instructions: "Review the change.",
      transition: "automatic" as const,
    },
  ];
  const saved = yield* template.save({ projectId, name: "Review changes", steps });
  const start = {
    projectId,
    id: saved.id,
    expectedRevision: saved.revision,
    expectedRecipients: [writer, reviewer].map((member) => ({
      memberId: member.id,
      expectedMemberRevision: member.revision,
    })),
    requestId: "start",
    brief: "Update the documentation.",
  };
  return { projectId, template, team, writer, reviewer, steps, saved, start };
});

function workflowThreads() {
  const launches = new Map<ThreadId, ThreadLaunch.ThreadLaunchInput>();
  const statuses = new Map<ThreadId, OrchestrationV2RunStatus>();
  const unrelatedTurns = new Set<ThreadId>();
  const stopped: ThreadId[] = [];
  const failedStops: ThreadId[] = [];
  let rejectedStop: CommandId | undefined;
  const threads = Layer.mock(ThreadManagement.ThreadManagementService)({
    isProviderInstanceEnabledForProject: () => Effect.succeed(true),
    getThreadShell: (threadId) =>
      Effect.sync(() => {
        const launch = launches.get(threadId);
        return launch === undefined
          ? null
          : ({ id: threadId, projectId: launch.projectId } as OrchestrationV2ThreadShell);
      }),
    getProjectThreadRecords: (({ threadId }: { threadId: ThreadId }) =>
      Effect.sync(() => {
        const status = statuses.get(threadId) ?? "running";
        const runId = RunId.make(`run-${threadId}`);
        return {
          runs: [{ id: runId, ordinal: 1, status }],
          messages: [],
          subagents: [],
          providerThreads: [],
          providerTurns: [],
          turnItems: [
            {
              type: "assistant_message",
              runId,
              ordinal: 1,
              text: "Working...",
              phase: "commentary",
              streaming: false,
            },
            {
              type: "assistant_message",
              runId,
              ordinal: 2,
              text: "Updated the guide.",
              phase: "final_answer",
              streaming: false,
            },
          ],
        };
      })) as ThreadManagement.ThreadManagementService["Service"]["getProjectThreadRecords"],
    waitForThread: ({ threadId, runId, untilDelegatedWorkSettled }) =>
      Effect.succeed({
        threadId,
        timedOut: false,
        run: { id: runId, status: statuses.get(threadId) } as OrchestrationV2Run,
        ...(untilDelegatedWorkSettled && unrelatedTurns.has(threadId)
          ? {
              resultRun: {
                id: RunId.make("unrelated-run"),
                status: "failed",
              } as OrchestrationV2Run,
            }
          : {}),
      }),
    dispatch: (command) =>
      Effect.gen(function* () {
        if (command.type !== "thread.stop") throw new Error("Expected a thread stop command.");
        if (rejectedStop === undefined) {
          rejectedStop = command.commandId;
          failedStops.push(command.threadId);
          return yield* new OrchestratorProjectionError({
            threadId: command.threadId,
            cause: new Error("Temporary read error"),
          });
        }
        if (command.commandId === rejectedStop) {
          return yield* new OrchestratorCommandPreviouslyRejectedError({
            commandId: command.commandId,
            commandType: command.type,
            detail: "Temporary projection read error",
          });
        }
        stopped.push(command.threadId);
        return { sequence: 1, storedEvents: [] };
      }),
  });
  const launcher = Layer.mock(ThreadLaunch.ThreadLaunchService)({
    launch: (input) =>
      Effect.sync(() => {
        launches.set(input.threadId!, input);
        return {
          threadId: input.threadId!,
          resumed: false,
          projection: {
            runs: [{ ordinal: 1, status: "starting" }],
          } as unknown as ThreadLaunch.ThreadLaunchResult["projection"],
        };
      }),
  });
  return {
    layer: Layer.merge(threads, launcher),
    launches,
    statuses,
    unrelatedTurns,
    stopped,
    failedStops,
  };
}

it.effect("requires matching recipients, then persists approval and its idempotent receipt", () => {
  const fixture = workflowThreads();
  return Effect.gen(function* () {
    const { projectId, template, team, writer, steps, saved, start } =
      yield* workflowFixture("manual");
    const assignments = yield* Assignments.make;
    const workflows = yield* WorkflowRuns.make;
    const updates = { ...draft, id: writer.id, expectedRevision: writer.revision, name: "Writer" };
    const current = yield* team.upsertMember({ projectId, ...updates });
    const stale = yield* workflows.start(start).pipe(Effect.flip);
    assert.strictEqual(stale.code, "revision_conflict");
    const input = {
      ...start,
      expectedRecipients: [
        { memberId: writer.id, expectedMemberRevision: current.revision },
        start.expectedRecipients[1]!,
      ],
    };
    const first = yield* workflows.start(input);
    assert.deepStrictEqual(yield* workflows.start(input), first);
    assert.strictEqual(
      (yield* workflows.start({ ...input, brief: "Different brief" }).pipe(Effect.flip)).code,
      "request_conflict",
    );
    assert.strictEqual(first.workflowSnapshot.recipients[0]?.name, "Writer");
    assert.lengthOf(yield* assignments.list(projectId), 1);
    const firstThread = first.attempts[0]!.threadId!;
    yield* assignments.launchPending;
    fixture.statuses.set(firstThread, "completed");
    fixture.unrelatedTurns.add(firstThread);
    yield* template.save({
      projectId,
      id: saved.id,
      expectedRevision: saved.revision,
      name: "Changed template",
      steps: steps.toReversed(),
    });
    const reopened = yield* WorkflowRuns.make;
    yield* reopened.tick;
    yield* reopened.tick;
    const [waiting] = yield* reopened.list(projectId);
    assert.strictEqual(waiting?.status, "awaiting_approval");
    assert.strictEqual(waiting?.workflowSnapshot.workflow.name, "Review changes");
    assert.strictEqual(waiting?.attempts[0]?.resultSummary, "Updated the guide.");
    assert.lengthOf(yield* assignments.list(projectId), 1);
    const otherProject = yield* addProject("workflow-foreign");
    assert.deepStrictEqual(yield* reopened.list(otherProject), []);
    const approve = {
      projectId,
      runId: first.id,
      expectedRevision: waiting!.revision,
      requestId: "approve",
      action: "approve" as const,
    };
    assert.strictEqual(
      (yield* reopened.advance({ ...approve, projectId: otherProject }).pipe(Effect.flip)).code,
      "run_not_found",
    );
    const [approved, duplicate] = yield* Effect.all(
      [reopened.advance(approve), reopened.advance(approve)],
      { concurrency: 2 },
    );
    assert.deepStrictEqual(approved, duplicate);
    assert.strictEqual(
      (yield* reopened.advance({ ...approve, requestId: "approve-again" }).pipe(Effect.flip)).code,
      "run_revision_conflict",
    );
    const secondThread = approved.attempts[1]!.threadId!;
    yield* assignments.launchPending;
    assert.include(
      fixture.launches.get(secondThread)?.initialMessage?.text ?? "",
      "Updated the guide.",
    );
    assert.include(fixture.launches.get(secondThread)?.initialMessage?.text ?? "", firstThread);
    fixture.statuses.set(secondThread, "completed");
    yield* reopened.tick;
    assert.strictEqual((yield* reopened.list(projectId))[0]?.status, "completed");
    assert.deepStrictEqual(yield* reopened.advance(approve), approved);
  }).pipe(Effect.provide(Layer.mergeAll(layer, providers, runSettings, fixture.layer)));
});

it.effect(
  "keeps prior attempts when a step fails or its original target becomes unavailable",
  () => {
    const fixture = workflowThreads();
    return Effect.gen(function* () {
      const { projectId, team, reviewer, writer, start } = yield* workflowFixture("automatic");
      const assignments = yield* Assignments.make;
      const workflows = yield* WorkflowRuns.make;
      const first = yield* workflows.start(start);
      yield* assignments.launchPending;
      fixture.statuses.set(first.attempts[0]!.threadId!, "failed");
      yield* workflows.tick;
      const [failed] = yield* workflows.list(projectId);
      assert.strictEqual(failed?.status, "failed");
      const retry = yield* workflows.advance({
        projectId,
        runId: first.id,
        expectedRevision: failed!.revision,
        requestId: "retry-original",
        action: "retry",
      });
      assert.deepStrictEqual(
        retry.attempts.map(({ member, status }) => [member.id, status]),
        [
          [writer.id, "failed"],
          [writer.id, "running"],
        ],
      );
      yield* assignments.launchPending;
      yield* team.archiveMember({
        projectId,
        id: reviewer.id,
        expectedRevision: reviewer.revision,
      });
      fixture.statuses.set(retry.attempts[1]!.threadId!, "completed");
      const reopened = yield* WorkflowRuns.make;
      yield* reopened.tick;
      const [blocked] = yield* reopened.list(projectId);
      assert.strictEqual(blocked?.status, "blocked");
      assert.strictEqual(blocked?.attempts[2]?.threadId, null);
      const replaced = yield* reopened.advance({
        projectId,
        runId: first.id,
        expectedRevision: blocked!.revision,
        requestId: "retry-replacement",
        action: "retry",
        replacement: { memberId: writer.id, expectedMemberRevision: writer.revision },
      });
      assert.deepStrictEqual(
        replaced.attempts.map(({ attempt, status }) => [attempt, status]),
        [
          [1, "failed"],
          [2, "succeeded"],
          [1, "blocked"],
          [2, "running"],
        ],
      );
      assert.strictEqual(replaced.workflowSnapshot.recipients[1]?.id, reviewer.id);
      assert.strictEqual(replaced.attempts[3]?.member.id, writer.id);
      assert.lengthOf(yield* assignments.list(projectId), 3);
    }).pipe(Effect.provide(Layer.mergeAll(layer, providers, runSettings, fixture.layer)));
  },
);

it.effect("recovers a durable stop and never advances when the old thread completes late", () => {
  const fixture = workflowThreads();
  return Effect.gen(function* () {
    const { projectId, start } = yield* workflowFixture("automatic");
    const assignments = yield* Assignments.make;
    const workflows = yield* WorkflowRuns.make;
    const queued = yield* workflows.start({ ...start, requestId: "queued-run" });
    yield* workflows.advance({
      projectId,
      runId: queued.id,
      expectedRevision: queued.revision,
      action: "stop",
      requestId: "stop-queued",
    });
    yield* assignments.launchPending;
    assert.strictEqual(fixture.launches.size, 0);
    const assignment = (yield* assignments.list(projectId))[0];
    assert.strictEqual(assignment?.launchStatus, "failed");
    assert.strictEqual(assignment?.cancelled, true);

    const running = yield* workflows.start(start);
    const threadId = running.attempts[0]!.threadId!;
    yield* assignments.launchPending;
    const stop = {
      projectId,
      runId: running.id,
      expectedRevision: running.revision,
      action: "stop" as const,
      requestId: "stop-running",
    };
    const stopped = yield* workflows.advance(stop);
    assert.strictEqual(stopped.status, "stopped");
    const reopened = yield* WorkflowRuns.make;
    yield* reopened.tick;
    assert.deepStrictEqual(fixture.failedStops, [threadId]);
    fixture.statuses.set(threadId, "completed");
    yield* reopened.tick;
    assert.deepStrictEqual(fixture.stopped, []);
    const restarted = yield* WorkflowRuns.make;
    yield* restarted.tick;
    yield* restarted.tick;
    assert.deepStrictEqual(fixture.stopped, [threadId]);
    assert.strictEqual(
      (yield* reopened.list(projectId)).find(({ id }) => id === running.id)?.status,
      "stopped",
    );
    assert.lengthOf(yield* assignments.list(projectId), 2);
    assert.deepStrictEqual(yield* reopened.advance(stop), stopped);
  }).pipe(Effect.provide(Layer.mergeAll(layer, providers, runSettings, fixture.layer)));
});

it.effect("recovers an automatic transition from a rolled-back write across SQLite reopen", () => {
  const fixture = workflowThreads();
  return Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const home = yield* fs.makeTempDirectoryScoped();
    const database = SqlitePersistence.layerFromPath(path.join(home, "state.sqlite"));
    const workspace = () =>
      Layer.mergeAll(
        ProjectStore.layer.pipe(Layer.provideMerge(database)),
        NodeCrypto.layer,
        providers,
        runSettings,
        fixture.layer,
      );
    const first = yield* Effect.gen(function* () {
      const { projectId, start } = yield* workflowFixture("automatic");
      const workflows = yield* WorkflowRuns.make;
      const assignments = yield* Assignments.make;
      const sql = yield* SqlClient.SqlClient;
      const run = yield* workflows.start(start);
      yield* assignments.assign({
        projectId,
        memberId: run.workflowSnapshot.recipients[1]!.id,
        expectedMemberRevision: run.workflowSnapshot.recipients[1]!.revision,
        requestId: `workflow:${run.id}:review:1`,
        brief: "Interfering assignment",
      });
      yield* assignments.launchPending;
      fixture.statuses.set(run.attempts[0]!.threadId!, "completed");
      yield* sql`
        CREATE TRIGGER fail_workflow_transition BEFORE UPDATE OF revision ON forge_workflow_runs
        WHEN NEW.revision > OLD.revision BEGIN
          SELECT RAISE(ABORT, 'failed transition write');
        END
      `;
      yield* workflows.tick;
      assert.deepStrictEqual(yield* workflows.list(projectId), [run]);
      assert.lengthOf(yield* assignments.list(projectId), 2);
      return { run, start };
    }).pipe(Effect.provide(workspace()));

    const advanced = yield* Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`DROP TRIGGER fail_workflow_transition`;
      const workflows = yield* WorkflowRuns.make;
      const assignments = yield* Assignments.make;
      assert.deepStrictEqual(yield* workflows.start(first.start), first.run);
      yield* workflows.tick;
      yield* workflows.tick;
      const [run] = yield* workflows.list(first.run.projectId);
      assert.strictEqual(run?.currentStepId, "review");
      assert.strictEqual(run?.status, "running");
      assert.lengthOf(yield* assignments.list(first.run.projectId), 3);
      return run!;
    }).pipe(Effect.provide(workspace()));

    yield* Effect.gen(function* () {
      const workflows = yield* WorkflowRuns.make;
      const assignments = yield* Assignments.make;
      yield* assignments.launchPending;
      yield* assignments.launchPending;
      assert.strictEqual(fixture.launches.size, 3);
      assert.isTrue(fixture.launches.has(advanced.attempts[1]!.threadId!));
      assert.deepStrictEqual(yield* workflows.list(first.run.projectId), [advanced]);
    }).pipe(Effect.provide(workspace()));
  }).pipe(Effect.provide(NodeServices.layer));
});
