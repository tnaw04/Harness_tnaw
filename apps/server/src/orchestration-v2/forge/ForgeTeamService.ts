import {
  ForgeMember,
  ForgeMemberId,
  ForgeTeamError,
  ModelSelection,
  isForgeProviderReady,
  type ForgeArchiveMemberInput,
  type ForgeReadProjectInput,
  type ForgeUpsertMemberInput,
  type ProjectId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as ProviderRegistry from "../../provider/ProviderRegistry.ts";
import * as ProjectStore from "../ProjectStore.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";

const modelSelectionJson = Schema.fromJsonString(ModelSelection);
const memberRow = ForgeMember.mapFields((fields) => ({
  ...fields,
  modelSelection: modelSelectionJson,
}));
const decodeRows = Schema.decodeUnknownEffect(Schema.Array(memberRow));
const encodeModelSelection = Schema.encodeEffect(modelSelectionJson);

const persistenceError = () => new ForgeTeamError({ code: "persistence" });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const projects = yield* ProjectStore.ProjectStoreV2;
  const providers = yield* ProviderRegistry.ProviderRegistry;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const random = yield* SecureRandom.SecureRandom;

  const columns = sql`
    member_id AS id,
    project_id AS "projectId",
    name,
    role_label AS "roleLabel",
    instructions,
    sprite_id AS "spriteId",
    model_selection_json AS "modelSelection",
    revision,
    archived_at AS "archivedAt"
  `;

  const projectFor = Effect.fn("forge.projectFor")(function* (projectId: ProjectId) {
    const project = yield* projects.getShell(projectId).pipe(Effect.mapError(persistenceError));
    if (Option.isNone(project) || project.value.archivedAt != null) {
      return yield* new ForgeTeamError({ code: "project_not_found" });
    }
    return project.value;
  });

  const currentMember = Effect.fn("forge.currentMember")(function* (
    projectId: ProjectId,
    id: ForgeMemberId,
  ) {
    const rows = yield* sql`
      SELECT ${columns} FROM forge_members
      WHERE project_id = ${projectId} AND member_id = ${id}
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));
    const member = rows[0];
    if (member === undefined) {
      return yield* new ForgeTeamError({ code: "member_not_found" });
    }
    return member;
  });

  const requireCurrentRevision = Effect.fn("forge.requireCurrentRevision")(function* (
    input: ForgeArchiveMemberInput,
  ) {
    const member = yield* currentMember(input.projectId, input.id);
    if (member.revision !== input.expectedRevision) {
      return yield* new ForgeTeamError({ code: "revision_conflict", currentMember: member });
    }
    if (member.archivedAt !== null) {
      return yield* new ForgeTeamError({ code: "member_archived", currentMember: member });
    }
    return member;
  });

  const readProject = Effect.fn("forge.readProject")(function* (input: ForgeReadProjectInput) {
    yield* projectFor(input.projectId);
    const members = yield* sql`
      SELECT ${columns} FROM forge_members
      WHERE project_id = ${input.projectId}
      ORDER BY name COLLATE NOCASE, member_id
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));
    return { projectId: input.projectId, members };
  });

  const requireModel = Effect.fn("forge.requireModel")(function* (
    project: Effect.Success<ReturnType<typeof projectFor>>,
    modelSelection: ModelSelection,
  ) {
    const { instanceId, model } = modelSelection;
    const provider = (yield* providers.getProviders).find(
      (entry) => entry.instanceId === instanceId,
    );
    const workspaceModels = provider?.workspaceSnapshots?.find(
      (snapshot) => snapshot.cwd === project.workspaceRoot,
    )?.models;
    const models = workspaceModels ?? provider?.models;
    if (
      !provider ||
      !isForgeProviderReady(provider) ||
      !models?.some((entry) => entry.slug === model) ||
      !(yield* threads.isProviderInstanceEnabledForProject({
        projectId: project.id,
        instanceId,
      }))
    ) {
      return yield* new ForgeTeamError({ code: "model_unavailable" });
    }
  });

  const resolveMember = Effect.fn("forge.resolveMember")(function* (
    input: ForgeArchiveMemberInput,
  ) {
    const project = yield* projectFor(input.projectId);
    const member = yield* requireCurrentRevision(input);
    yield* requireModel(project, member.modelSelection);
    return member;
  });

  const resolveDelegationMember = Effect.fn("forge.resolveDelegationMember")(function* (
    projectId: ProjectId,
    id: ForgeMemberId,
  ) {
    yield* projectFor(projectId);
    const member = yield* currentMember(projectId, id);
    if (member.archivedAt !== null) {
      return yield* new ForgeTeamError({ code: "member_archived" });
    }
    return member;
  });

  const upsertMember = Effect.fn("forge.upsertMember")(function* (input: ForgeUpsertMemberInput) {
    const project = yield* projectFor(input.projectId);
    if (input.id !== undefined) yield* requireCurrentRevision(input);
    yield* requireModel(project, input.modelSelection);
    const encodedModel = yield* encodeModelSelection(input.modelSelection).pipe(
      Effect.mapError(persistenceError),
    );
    if (input.id === undefined) {
      const id = ForgeMemberId.make(yield* random.uuidV4());
      const member: ForgeMember = {
        id,
        projectId: input.projectId,
        name: input.name,
        roleLabel: input.roleLabel,
        instructions: input.instructions,
        spriteId: input.spriteId,
        modelSelection: input.modelSelection,
        revision: 1,
        archivedAt: null,
      };
      yield* sql`
        INSERT INTO forge_members
          (project_id, member_id, name, role_label, instructions, sprite_id, model_selection_json, revision)
        VALUES
          (${member.projectId}, ${member.id}, ${member.name}, ${member.roleLabel}, ${member.instructions},
           ${member.spriteId}, ${encodedModel}, ${member.revision})
      `.pipe(Effect.mapError(persistenceError));
      return member;
    }
    const updated = yield* sql`
      UPDATE forge_members
      SET name = ${input.name}, role_label = ${input.roleLabel}, instructions = ${input.instructions},
          sprite_id = ${input.spriteId}, model_selection_json = ${encodedModel}, revision = revision + 1
      WHERE project_id = ${input.projectId} AND member_id = ${input.id}
        AND revision = ${input.expectedRevision} AND archived_at IS NULL
      RETURNING ${columns}
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));
    if (updated[0]) return updated[0];
    yield* requireCurrentRevision(input);
    return yield* persistenceError();
  });

  const archiveMember = Effect.fn("forge.archiveMember")(function* (
    input: ForgeArchiveMemberInput,
  ) {
    yield* projectFor(input.projectId);
    const now = DateTime.formatIso(yield* DateTime.now);
    const updated = yield* sql`
      UPDATE forge_members
      SET archived_at = ${now}, revision = revision + 1
      WHERE project_id = ${input.projectId} AND member_id = ${input.id}
        AND revision = ${input.expectedRevision} AND archived_at IS NULL
      RETURNING ${columns}
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));
    if (updated[0]) return updated[0];
    yield* requireCurrentRevision(input);
    return yield* persistenceError();
  });

  return {
    requireProject: projectFor,
    readProject,
    upsertMember,
    archiveMember,
    resolveMember,
    resolveDelegationMember,
  };
});

export class ForgeTeam extends Context.Service<ForgeTeam, Effect.Success<typeof make>>()(
  "t3/orchestration-v2/forge/ForgeTeamService/ForgeTeam",
) {}

export const layer = Layer.effect(ForgeTeam, make);
