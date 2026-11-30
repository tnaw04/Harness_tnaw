import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  EventId,
  ForgeWorkflowStepId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as SqlitePersistence from "../../persistence/Sqlite.ts";
import * as ProviderRegistry from "../../provider/ProviderRegistry.ts";
import * as ProjectStore from "../ProjectStore.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";
import * as ForgeTeam from "./ForgeTeamService.ts";
import * as Workflows from "./ForgeWorkflowService.ts";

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
