import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  DEFAULT_SERVER_SETTINGS,
  EventId,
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

function withWorkspace<A, E, R>(effect: Effect.Effect<A, E, R>) {
  return effect.pipe(
    Effect.provide(
      Layer.mergeAll(
        ProjectStore.layer.pipe(Layer.provideMerge(Sqlite.layerMemory)),
        NodeCrypto.layer,
        Layer.mock(ProviderRegistry.ProviderRegistry)({ getProviders: Effect.succeed([provider]) }),
        Layer.mock(ThreadManagement.ThreadManagementService)({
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
                return {} as ThreadLaunch.ThreadLaunchResult;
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
