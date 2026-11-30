import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { assert, it } from "@effect/vitest";
import {
  EventId,
  ProjectId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";

import * as SqlitePersistence from "../../persistence/Sqlite.ts";
import * as ProviderRegistry from "../../provider/ProviderRegistry.ts";
import * as ProjectStore from "../ProjectStore.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";
import * as ForgeTeam from "./ForgeTeamService.ts";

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
const makeTeam = (available: Effect.Effect<ReadonlyArray<ServerProvider>>) =>
  ForgeTeam.make.pipe(
    Effect.provide(
      Layer.merge(
        Layer.mock(ProviderRegistry.ProviderRegistry)({ getProviders: available }),
        Layer.mock(ThreadManagement.ThreadManagementService)({
          isProviderInstanceEnabledForProject: () => Effect.succeed(true),
        }),
      ),
    ),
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

it.layer(layer)("ForgeTeamService", (it) => {
  it.effect(
    "keeps distinct members on the same CLI and reads them only in the owning project",
    () =>
      Effect.gen(function* () {
        const one = yield* addProject("forge-team-one");
        const two = yield* addProject("forge-team-two");
        const team = yield* makeTeam(Effect.succeed([provider]));
        const worker = yield* team.upsertMember({ projectId: one, ...draft });
        const reviewer = yield* team.upsertMember({
          projectId: one,
          ...draft,
          name: "Bot review",
          roleLabel: "Kiểm tra",
        });
        assert.notStrictEqual(worker.id, reviewer.id);
        assert.strictEqual(worker.revision, 1);

        const reopened = yield* makeTeam(Effect.succeed([provider]));
        const roster = yield* reopened.readProject({ projectId: one });
        assert.deepStrictEqual(
          new Set(roster.members.map((entry) => entry.id)),
          new Set([worker.id, reviewer.id]),
        );
        assert.deepStrictEqual((yield* reopened.readProject({ projectId: two })).members, []);

        const error = yield* Effect.flip(
          reopened.archiveMember({
            projectId: two,
            id: worker.id,
            expectedRevision: worker.revision,
          }),
        );
        assert.strictEqual(error.code, "member_not_found");
      }),
  );

  it.effect("uses revisions for edits and preserves archived rows", () =>
    Effect.gen(function* () {
      const projectId = yield* addProject("forge-team-conflicts");
      const team = yield* makeTeam(Effect.succeed([provider]));
      const initial = yield* team.upsertMember({ projectId, ...draft });
      const update = { projectId, ...draft, id: initial.id, expectedRevision: initial.revision };
      const edited = yield* team.upsertMember({ ...update, roleLabel: "Điều phối" });
      const conflict = yield* Effect.flip(team.upsertMember(update));
      assert.strictEqual(conflict.code, "revision_conflict");
      assert.deepStrictEqual(conflict.currentMember, edited);

      const archived = yield* team.archiveMember({
        projectId,
        id: edited.id,
        expectedRevision: edited.revision,
      });
      assert.strictEqual(archived.revision, 3);
      assert.isNotNull(archived.archivedAt);
      assert.deepStrictEqual((yield* team.readProject({ projectId })).members, [archived]);
    }),
  );

  it.effect("rejects missing projects and a model removed from a provider catalog", () =>
    Effect.gen(function* () {
      const projectId = yield* addProject("forge-team-targets");
      const providers = yield* Ref.make<ReadonlyArray<ServerProvider>>([provider]);
      const team = yield* makeTeam(Ref.get(providers));
      const missing = yield* Effect.flip(
        team.upsertMember({ projectId: ProjectId.make("missing"), ...draft }),
      );
      assert.strictEqual(missing.code, "project_not_found");

      const old = yield* team.upsertMember({ projectId, ...draft });
      yield* Ref.set(providers, [{ ...provider, auth: { status: "unauthenticated" } }]);
      const signedOut = yield* Effect.flip(team.upsertMember({ projectId, ...draft }));
      assert.strictEqual(signedOut.code, "model_unavailable");
      yield* Ref.set(providers, [
        {
          ...provider,
          models: [{ slug: "gpt-5.5", name: "GPT-5.5", capabilities: null, isCustom: false }],
        },
      ]);
      const stale = yield* Effect.flip(
        team.upsertMember({ projectId, ...draft, id: old.id, expectedRevision: old.revision }),
      );
      assert.strictEqual(stale.code, "model_unavailable");
      assert.deepStrictEqual((yield* team.readProject({ projectId })).members, [old]);
    }),
  );
});
