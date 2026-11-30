import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  EventId,
  type OrchestrationV2Run,
  type OrchestrationV2ThreadShell,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as Sqlite from "../../persistence/Sqlite.ts";
import * as ProviderRegistry from "../../provider/ProviderRegistry.ts";
import * as ServerSettings from "../../serverSettings.ts";
import * as ProjectStore from "../ProjectStore.ts";
import * as ThreadLaunch from "../ThreadLaunchService.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";
import * as Assignments from "./ForgeAssignmentService.ts";
import * as Team from "./ForgeTeamService.ts";

const now = "2026-11-30T00:00:00.000Z";
const projectId = ProjectId.make("forge-assignment-test");
const instanceId = ProviderInstanceId.make("codex");
const provider: ServerProvider = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  installed: true,
  enabled: true,
  status: "ready",
  auth: { status: "authenticated" },
  version: null,
  checkedAt: now,
  models: [{ slug: "gpt-5.4", name: "GPT-5.4", capabilities: null, isCustom: false }],
  skills: [],
  slashCommands: [],
};

function withWorkspace<A, E, R>(
  effect: Effect.Effect<A, E, R>,
  getThreadShell: ThreadManagement.ThreadManagementService["Service"]["getThreadShell"] = () =>
    Effect.succeed(null),
) {
  return effect.pipe(
    Effect.provide(
      Layer.mergeAll(
        ProjectStore.layer.pipe(Layer.provideMerge(Sqlite.layerMemory)),
        NodeCrypto.layer,
        Layer.mock(ProviderRegistry.ProviderRegistry)({ getProviders: Effect.succeed([provider]) }),
        Layer.mock(ThreadManagement.ThreadManagementService)({
          getThreadShell,
          isProviderInstanceEnabledForProject: () => Effect.succeed(true),
        }),
        Layer.mock(ServerSettings.ServerSettingsService)({
          getSettings: Effect.succeed({
            ...DEFAULT_SERVER_SETTINGS,
            defaultRuntimeMode: "approval-required",
          }),
        }),
      ),
    ),
  );
}

const createMember = Effect.gen(function* () {
  const projectStore = yield* ProjectStore.ProjectStoreV2;
  yield* projectStore.apply({
    sequence: 1,
    eventId: EventId.make("forge-assignment-created"),
    aggregateKind: "project",
    aggregateId: projectId,
    occurredAt: now,
    commandId: null,
    causationEventId: null,
    correlationId: null,
    metadata: {},
    type: "project.created",
    payload: {
      projectId,
      title: "Forge test",
      workspaceRoot: "/tmp/forge-assignment-test",
      defaultModelSelection: null,
      scripts: [],
      createdAt: now,
      updatedAt: now,
    },
  });
  const team = yield* Team.make;
  return yield* team.upsertMember({
    projectId,
    name: "Kiểm tra",
    roleLabel: "Review",
    instructions: "Chỉ phân tích diff.",
    spriteId: "copper",
    modelSelection: { instanceId, model: "gpt-5.4" },
  });
});

function launchResult(
  input: ThreadLaunch.ThreadLaunchInput,
  status: OrchestrationV2Run["status"],
): ThreadLaunch.ThreadLaunchResult {
  return {
    threadId: input.threadId!,
    resumed: true,
    projection: {
      runs: [{ ordinal: 1, status }],
    } as unknown as ThreadLaunch.ThreadLaunchResult["projection"],
  };
}

it.effect("reserves one assignment on a repeated request and rejects a different brief", () =>
  withWorkspace(
    Effect.gen(function* () {
      const member = yield* createMember;
      const assignments = yield* Assignments.make;
      const input = {
        projectId,
        memberId: member.id,
        expectedMemberRevision: member.revision,
        requestId: "request-one",
        brief: "Xem diff",
      };
      const [first, replay] = yield* Effect.all(
        [assignments.assign(input), assignments.assign(input)],
        { concurrency: 2 },
      );
      assert.deepStrictEqual(first, replay);
      const conflict = yield* assignments
        .assign({ ...input, brief: "Viết lại tài liệu" })
        .pipe(Effect.flip);
      assert.strictEqual(conflict.code, "request_conflict");
      const stale = yield* assignments
        .assign({ ...input, requestId: "request-two", expectedMemberRevision: 99 })
        .pipe(Effect.flip);
      assert.strictEqual(stale.code, "revision_conflict");
      const elsewhere = yield* assignments
        .assign({ ...input, projectId: ProjectId.make("another-project") })
        .pipe(Effect.flip);
      assert.strictEqual(elsewhere.code, "project_not_found");
    }),
  ),
);

it.effect("resumes a durable queued assignment with the same thread and role snapshot", () =>
  withWorkspace(
    Effect.gen(function* () {
      const member = yield* createMember;
      const original = yield* Assignments.make;
      const accepted = yield* original.assign({
        projectId,
        memberId: member.id,
        expectedMemberRevision: member.revision,
        requestId: "request-before-restart",
        brief: "Nêu các thay đổi.",
      });
      const launchInputs: ThreadLaunch.ThreadLaunchInput[] = [];
      const restarted = yield* Assignments.make;
      const launchPending = restarted.launchPending.pipe(
        Effect.provide(
          Layer.mock(ThreadLaunch.ThreadLaunchService)({
            launch: (input) =>
              Effect.sync(() => {
                launchInputs.push(input);
                return launchResult(input, "starting");
              }),
          }),
        ),
      );
      yield* launchPending;
      yield* launchPending;
      assert.lengthOf(launchInputs, 1);
      assert.strictEqual(launchInputs[0]?.threadId, accepted.threadId);
      assert.strictEqual(launchInputs[0]?.runtimeMode, "approval-required");
      assert.deepStrictEqual(launchInputs[0]?.modelSelection, member.modelSelection);
      assert.include(launchInputs[0]?.initialMessage?.text ?? "", "Chỉ phân tích diff.");
      assert.include(launchInputs[0]?.initialMessage?.text ?? "", "Nêu các thay đổi.");
      assert.strictEqual((yield* restarted.list(projectId))[0]?.launchStatus, "launched");
    }),
  ),
);

it.effect(
  "replays the same command after errors on either side of the durable thread claim",
  () => {
    let shell: OrchestrationV2ThreadShell | null = null;
    return withWorkspace(
      Effect.gen(function* () {
        const member = yield* createMember;
        const assignments = yield* Assignments.make;
        const accepted = yield* assignments.assign({
          projectId,
          memberId: member.id,
          expectedMemberRevision: member.revision,
          requestId: "request-interrupted",
          brief: "Kiểm tra khôi phục.",
        });
        const launchInputs: ThreadLaunch.ThreadLaunchInput[] = [];
        const launchPending = assignments.launchPending.pipe(
          Effect.provide(
            Layer.mock(ThreadLaunch.ThreadLaunchService)({
              launch: (input) =>
                Effect.suspend(() => {
                  launchInputs.push(input);
                  if (launchInputs.length <= 2) {
                    return Effect.fail(
                      new ThreadLaunch.ThreadLaunchError({
                        commandId: input.commandId,
                        projectId,
                        operation: "update-thread",
                        cause: new Error("Temporary projection read failure"),
                      }),
                    );
                  }
                  return Effect.succeed(
                    launchResult(input, launchInputs.length === 3 ? "preparing" : "starting"),
                  );
                }),
            }),
          ),
        );

        yield* launchPending;
        assert.strictEqual((yield* assignments.list(projectId))[0]?.launchStatus, "queued");
        shell = { id: accepted.threadId } as OrchestrationV2ThreadShell;
        yield* launchPending;
        assert.strictEqual((yield* assignments.list(projectId))[0]?.launchStatus, "queued");
        yield* launchPending;
        assert.strictEqual((yield* assignments.list(projectId))[0]?.launchStatus, "queued");
        yield* launchPending;
        yield* launchPending;
        assert.strictEqual((yield* assignments.list(projectId))[0]?.launchStatus, "launched");
        assert.deepStrictEqual(
          launchInputs.map(({ commandId, threadId }) => [String(commandId), String(threadId)]),
          Array.from({ length: 4 }, () => [`forge:${accepted.assignmentId}`, accepted.threadId]),
        );
      }),
      () => Effect.sync(() => shell),
    );
  },
);

it.effect("fails a disabled launch while continuing to process other assignments", () =>
  withWorkspace(
    Effect.gen(function* () {
      const member = yield* createMember;
      const assignments = yield* Assignments.make;
      const input = { projectId, memberId: member.id, expectedMemberRevision: member.revision };
      const disabled = yield* assignments.assign({ ...input, requestId: "disabled", brief: "One" });
      const available = yield* assignments.assign({
        ...input,
        requestId: "available",
        brief: "Two",
      });
      yield* assignments.launchPending.pipe(
        Effect.provide(
          Layer.mock(ThreadLaunch.ThreadLaunchService)({
            launch: (input) =>
              input.threadId === disabled.threadId
                ? Effect.fail(
                    new ThreadManagement.ThreadManagementProviderInstanceDisabledError({
                      projectId,
                      instanceId,
                    }),
                  )
                : Effect.succeed(launchResult(input, "starting")),
          }),
        ),
      );
      const results = new Map(
        (yield* assignments.list(projectId)).map((result) => [
          result.assignmentId,
          result.launchStatus,
        ]),
      );
      assert.strictEqual(results.get(disabled.assignmentId), "failed");
      assert.strictEqual(results.get(available.assignmentId), "launched");
    }),
  ),
);

it.effect("visits later assignments while an earlier batch still needs a retry", () =>
  withWorkspace(
    Effect.gen(function* () {
      const member = yield* createMember;
      const assignments = yield* Assignments.make;
      yield* Effect.forEach(
        Array.from({ length: 21 }, (_, index) => index),
        (index) =>
          assignments.assign({
            projectId,
            memberId: member.id,
            expectedMemberRevision: member.revision,
            requestId: `job-${index}`,
            brief: `Work ${index}`,
          }),
      );
      const attempted = new Set<string>();
      const tick = assignments.launchPending.pipe(
        Effect.provide(
          Layer.mock(ThreadLaunch.ThreadLaunchService)({
            launch: (input) =>
              Effect.gen(function* () {
                attempted.add(input.commandId);
                return yield* new ThreadLaunch.ThreadLaunchError({
                  operation: "read-receipt",
                  commandId: input.commandId,
                  projectId,
                  cause: "Database busy",
                });
              }),
          }),
        ),
      );
      yield* tick;
      yield* tick;
      assert.strictEqual(attempted.size, 21);
    }),
  ),
);
