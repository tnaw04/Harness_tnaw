import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import {
  type ForgeAdvanceWorkflowInput,
  type ForgeAssignInput,
  ForgeAssignmentId,
  type ForgeAssignmentReceipt,
  ForgeMemberId,
  type ForgeMember,
  type ForgePreviewWorkflowInput,
  type ForgeProject,
  type ForgeReadProjectInput,
  type ForgeStartWorkflowInput,
  type ForgeTeamError,
  type ForgeWorkflow,
  ForgeWorkflowError,
  ForgeWorkflowId,
  type ForgeWorkflowPreview,
  type ForgeWorkflowRun,
  ForgeWorkflowRunId,
  ForgeWorkflowStepId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  WS_METHODS,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as TestConsole from "effect/testing/TestConsole";
import { Command } from "effect/cli";
import { vi } from "vite-plus/test";

import { harnessForgeCommands } from "./harnessForge.ts";
import * as HarnessRpc from "./harnessRpc.ts";
import * as HarnessServer from "./harnessServer.ts";
import * as ThreadCli from "./thread.ts";

const projectId = ProjectId.make("forge-project");
const date = "2026-11-01T12:00:00.000Z";
const reviewer: ForgeMember = {
  id: ForgeMemberId.make("reviewer-id"),
  projectId,
  name: "Reviewer",
  roleLabel: "Review",
  instructions: "",
  spriteId: "iron",
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "test-model" },
  revision: 3,
  archivedAt: null,
};
const replacement: ForgeMember = {
  ...reviewer,
  id: ForgeMemberId.make("replacement-id"),
  name: "Replacement",
  revision: 8,
};
const archived: ForgeMember = {
  ...reviewer,
  id: ForgeMemberId.make("archived-id"),
  name: "Former reviewer",
  archivedAt: date,
};
const stepId = ForgeWorkflowStepId.make("step-1");
const workflow: ForgeWorkflow = {
  projectId,
  id: ForgeWorkflowId.make("workflow-1"),
  name: "Release review",
  revision: 5,
  updatedAt: date,
  steps: [
    {
      id: stepId,
      name: "Review changes",
      memberId: reviewer.id,
      instructions: "Inspect changes",
      transition: "manual",
    },
  ],
};
const preview = { workflow, recipients: [{ ...reviewer, revision: 4 }] };
const receipt = {
  assignmentId: ForgeAssignmentId.make("assignment-1"),
  threadId: ThreadId.make("thread-1"),
};
const workflowRun: ForgeWorkflowRun = {
  id: ForgeWorkflowRunId.make("run-1"),
  projectId,
  workflowSnapshot: preview,
  requestId: "start-request",
  brief: "Review the release",
  status: "awaiting_approval",
  currentStepId: stepId,
  revision: 7,
  attempts: [],
  createdAt: date,
  updatedAt: date,
};
const project: typeof ForgeProject.Type = {
  projectId,
  members: [reviewer, replacement, archived],
  assignments: [],
  handoffs: [],
  workflows: [workflow],
  workflowRuns: [workflowRun],
};
const runCli = Command.runWith(
  Command.make("harness").pipe(Command.withSubcommands(harnessForgeCommands)),
  { version: "0.0.0" },
);
const runtime = Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, NetService.layer);
const invoke = Effect.fn("test.harness.forge")((args: ReadonlyArray<string>) =>
  runCli(args).pipe(
    Effect.provideService(HostProcess.WorkingDirectory, "/test/forge"),
    Effect.provide(runtime),
  ),
);

interface ForgeTestRpc {
  [WS_METHODS.forgeAssign]: (
    input: ForgeAssignInput,
  ) => Effect.Effect<ForgeAssignmentReceipt, ForgeTeamError>;
  [WS_METHODS.forgePreviewWorkflow]: (
    input: ForgePreviewWorkflowInput,
  ) => Effect.Effect<ForgeWorkflowPreview, ForgeWorkflowError>;
  [WS_METHODS.forgeStartWorkflow]: (
    input: ForgeStartWorkflowInput,
  ) => Effect.Effect<ForgeWorkflowRun, ForgeWorkflowError>;
  [WS_METHODS.forgeAdvanceWorkflow]: (
    input: ForgeAdvanceWorkflowInput,
  ) => Effect.Effect<ForgeWorkflowRun, ForgeWorkflowError>;
}

function connect(snapshot = project, handlers: Partial<ForgeTestRpc> = {}) {
  const tools: ThreadCli.ThreadTools = {
    call: (_name, _args, schema) =>
      Schema.decodeEffect(schema)({
        projects: [
          { id: projectId, title: "Forge project", workspaceRoot: "/test/forge" },
          { id: ProjectId.make("other"), title: "Other", workspaceRoot: "/test/other" },
        ],
        nextCursor: null,
      }).pipe(
        Effect.mapError(
          () =>
            new ThreadCli.ThreadToolFailedError({
              tool: "t3_project_list",
              detail: "Unexpected project list decoder",
            }),
        ),
      ),
  };
  const serverScope = vi
    .spyOn(HarnessServer, "ensureHarnessServer")
    .mockImplementation((flags) => Effect.succeed(flags));
  const threadScope = vi
    .spyOn(ThreadCli, "withThreadTools")
    .mockImplementation(
      <A, E, R>(
        _flags: Parameters<typeof ThreadCli.withThreadTools>[0],
        use: (value: ThreadCli.ThreadTools) => Effect.Effect<A, E, R>,
      ) => use(tools),
    );
  const readProject = vi
    .fn<(input: ForgeReadProjectInput) => Effect.Effect<typeof ForgeProject.Type>>()
    .mockReturnValue(Effect.succeed(snapshot));
  const rpc = {
    [WS_METHODS.forgeReadProject]: readProject,
    ...handlers,
  } as unknown as HarnessRpc.HarnessRpc;
  const forgeScope = vi
    .spyOn(HarnessRpc, "withHarnessRpc")
    .mockImplementation(
      <A, E, R>(
        _flags: Parameters<typeof HarnessRpc.withHarnessRpc>[0],
        use: (value: HarnessRpc.HarnessRpc) => Effect.Effect<A, E, R>,
      ) => use(rpc),
    );
  return {
    readProject,
    [Symbol.dispose]() {
      serverScope.mockRestore();
      threadScope.mockRestore();
      forgeScope.mockRestore();
    },
  };
}

it.effect("lists active project bots as one JSON document from the current directory", () =>
  Effect.gen(function* () {
    using connection = connect();
    yield* invoke(["team", "list", "--json"]);
    assert.deepStrictEqual(connection.readProject.mock.calls, [[{ projectId }]]);
    assert.deepStrictEqual(yield* TestConsole.logLines, [
      JSON.stringify({ projectId, members: [reviewer, replacement] }),
    ]);
  }),
);

it.effect("prints Vietnamese by default and supports English text", () =>
  Effect.gen(function* () {
    using _connection = connect({ ...project, members: [] });
    yield* invoke(["team", "list"]);
    yield* invoke(["team", "list", "--lang", "en"]);
    const [viLine, enLine] = yield* TestConsole.logLines;
    assert.match(String(viLine), /Chưa có bot/);
    assert.match(String(enLine), /No bots/);
  }),
);

it.effect("gives an exact bot ID priority over a name and accepts a unique exact name", () =>
  Effect.gen(function* () {
    const assign = vi
      .fn<ForgeTestRpc[typeof WS_METHODS.forgeAssign]>()
      .mockReturnValue(Effect.succeed(receipt));
    using _connection = connect(
      {
        ...project,
        members: [reviewer, replacement, { ...archived, archivedAt: null, name: "reviewer-id" }],
      },
      { [WS_METHODS.forgeAssign]: assign },
    );
    yield* invoke([
      "assign",
      "--project",
      "/test/forge/nested",
      "--bot",
      "reviewer-id",
      "Inspect code",
      "--json",
    ]);
    yield* invoke([
      "assign",
      "--project",
      "forge-project",
      "--bot",
      "Replacement",
      "Check tests",
      "--json",
    ]);
    const calls = assign.mock.calls.map(([input]) => input);
    assert.deepStrictEqual(
      calls.map(({ requestId: _requestId, ...input }) => input),
      [
        { projectId, memberId: reviewer.id, expectedMemberRevision: 3, brief: "Inspect code" },
        { projectId, memberId: replacement.id, expectedMemberRevision: 8, brief: "Check tests" },
      ],
    );
    assert.ok(calls[0]?.requestId);
    assert.notStrictEqual(calls[0]?.requestId, calls[1]?.requestId);
    assert.deepStrictEqual(yield* TestConsole.logLines, [
      JSON.stringify(receipt),
      JSON.stringify(receipt),
    ]);
  }),
);

it.effect("rejects ambiguous, inexact, and archived bot selectors before assignment", () =>
  Effect.gen(function* () {
    const assign = vi.fn<ForgeTestRpc[typeof WS_METHODS.forgeAssign]>();
    using _connection = connect(
      {
        ...project,
        members: [reviewer, { ...replacement, name: "Reviewer" }, archived],
      },
      { [WS_METHODS.forgeAssign]: assign },
    );
    for (const bot of ["Reviewer", "reviewer", "archived-id"]) {
      const error = yield* invoke(["assign", "--bot", bot, "Inspect code", "--json"]).pipe(
        Effect.flip,
      );
      assert.instanceOf(error, ThreadCli.ThreadUsageError);
    }
    assert.strictEqual(assign.mock.calls.length, 0);
    assert.deepStrictEqual(yield* TestConsole.logLines, []);
  }),
);

it.effect(
  "lists and previews named workflows and starts with the preview recipient revisions",
  () =>
    Effect.gen(function* () {
      const previewWorkflow = vi
        .fn<ForgeTestRpc[typeof WS_METHODS.forgePreviewWorkflow]>()
        .mockReturnValue(Effect.succeed(preview));
      const start = vi
        .fn<ForgeTestRpc[typeof WS_METHODS.forgeStartWorkflow]>()
        .mockReturnValue(Effect.succeed(workflowRun));
      using _connection = connect(project, {
        [WS_METHODS.forgePreviewWorkflow]: previewWorkflow,
        [WS_METHODS.forgeStartWorkflow]: start,
      });
      yield* invoke(["workflow", "list", "--json"]);
      yield* invoke(["workflow", "preview", "Release review", "--json"]);
      yield* invoke(["workflow", "run", "Release review", "Review the release", "--json"]);
      yield* invoke(["workflow", "run", workflow.id, "--json"]);
      assert.deepStrictEqual(previewWorkflow.mock.calls, [
        [{ projectId, id: workflow.id, expectedRevision: 5 }],
        [{ projectId, id: workflow.id, expectedRevision: 5 }],
        [{ projectId, id: workflow.id, expectedRevision: 5 }],
      ]);
      assert.deepStrictEqual(
        start.mock.calls.map(([{ requestId: _requestId, ...input }]) => input),
        [
          {
            projectId,
            id: workflow.id,
            expectedRevision: 5,
            expectedRecipients: [{ memberId: reviewer.id, expectedMemberRevision: 4 }],
            brief: "Review the release",
          },
          {
            projectId,
            id: workflow.id,
            expectedRevision: 5,
            expectedRecipients: [{ memberId: reviewer.id, expectedMemberRevision: 4 }],
            brief: workflow.name,
          },
        ],
      );
      assert.ok(start.mock.calls[0]?.[0].requestId);
      assert.deepStrictEqual(yield* TestConsole.logLines, [
        JSON.stringify({ projectId, workflows: [workflow] }),
        JSON.stringify(preview),
        JSON.stringify(workflowRun),
        JSON.stringify(workflowRun),
      ]);
    }),
);

it.effect("rejects duplicate workflow names before making a preview request", () =>
  Effect.gen(function* () {
    const previewWorkflow = vi.fn<ForgeTestRpc[typeof WS_METHODS.forgePreviewWorkflow]>();
    using _connection = connect(
      {
        ...project,
        workflows: [workflow, { ...workflow, id: ForgeWorkflowId.make("workflow-2") }],
      },
      { [WS_METHODS.forgePreviewWorkflow]: previewWorkflow },
    );
    for (const name of ["Release review", "release review"]) {
      const error = yield* invoke(["workflow", "run", name, "Review", "--json"]).pipe(Effect.flip);
      assert.instanceOf(error, ThreadCli.ThreadUsageError);
    }
    assert.strictEqual(previewWorkflow.mock.calls.length, 0);
  }),
);

it.effect("acts on the exact run and carries its revision and any replacement revision", () =>
  Effect.gen(function* () {
    const advance = vi
      .fn<ForgeTestRpc[typeof WS_METHODS.forgeAdvanceWorkflow]>()
      .mockReturnValue(Effect.succeed(workflowRun));
    using _connection = connect(
      {
        ...project,
        workflowRuns: [
          { ...workflowRun, id: ForgeWorkflowRunId.make("run-10"), revision: 18 },
          workflowRun,
        ],
      },
      { [WS_METHODS.forgeAdvanceWorkflow]: advance },
    );
    yield* invoke(["workflow", "status", "run-1", "--json"]);
    yield* invoke(["workflow", "approve", "run-1", "--bot", "Replacement", "--json"]);
    yield* invoke(["workflow", "retry", "run-1", "--json"]);
    yield* invoke(["workflow", "stop", "run-1", "--json"]);
    const common = { projectId, runId: workflowRun.id, expectedRevision: 7 };
    const calls = advance.mock.calls.map(([input]) => input);
    assert.deepStrictEqual(
      calls.map(({ requestId: _requestId, ...input }) => input),
      [
        {
          ...common,
          action: "approve",
          replacement: { memberId: replacement.id, expectedMemberRevision: 8 },
        },
        { ...common, action: "retry" },
        { ...common, action: "stop" },
      ],
    );
    assert.strictEqual(new Set(calls.map(({ requestId }) => requestId)).size, 3);
    assert.deepStrictEqual(
      yield* TestConsole.logLines,
      Array.from({ length: 4 }, () => JSON.stringify(workflowRun)),
    );
  }),
);

it.effect(
  "leaves a concurrent workflow revision conflict visible and sends the mutation once",
  () =>
    Effect.gen(function* () {
      const conflict = new ForgeWorkflowError({
        code: "run_revision_conflict",
        currentRun: { ...workflowRun, revision: 8 },
      });
      const advance = vi
        .fn<ForgeTestRpc[typeof WS_METHODS.forgeAdvanceWorkflow]>()
        .mockReturnValue(Effect.fail(conflict));
      using _connection = connect(project, { [WS_METHODS.forgeAdvanceWorkflow]: advance });
      const error = yield* invoke(["workflow", "approve", "run-1", "--json"]).pipe(Effect.flip);
      assert.strictEqual(error, conflict);
      assert.strictEqual(advance.mock.calls.length, 1);
      assert.deepStrictEqual(yield* TestConsole.logLines, []);
    }),
);
