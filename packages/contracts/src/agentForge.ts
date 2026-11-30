import * as Schema from "effect/Schema";

import { IsoDateTime, PositiveInt, ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { isProviderAvailable, type ServerProvider } from "./server.ts";

export const ForgeMemberId = TrimmedNonEmptyString.check(Schema.isMaxLength(64)).pipe(
  Schema.brand("ForgeMemberId"),
);
export type ForgeMemberId = typeof ForgeMemberId.Type;

const ForgeMemberDraft = Schema.Struct({
  name: TrimmedNonEmptyString.check(Schema.isMaxLength(60)),
  roleLabel: TrimmedNonEmptyString.check(Schema.isMaxLength(60)),
  instructions: Schema.String.check(Schema.isMaxLength(4000)),
  spriteId: Schema.Literals(["iron", "copper", "crystal"]),
  modelSelection: ModelSelection,
});

export const ForgeMember = Schema.Struct({
  id: ForgeMemberId,
  projectId: ProjectId,
  ...ForgeMemberDraft.fields,
  revision: PositiveInt,
  archivedAt: Schema.NullOr(IsoDateTime),
});
export type ForgeMember = typeof ForgeMember.Type;

export const isForgeProviderReady = (provider: ServerProvider): boolean =>
  isProviderAvailable(provider) &&
  provider.enabled &&
  provider.installed &&
  provider.status !== "error" &&
  provider.status !== "disabled" &&
  provider.auth.status !== "unauthenticated";

export const ForgeReadProjectInput = Schema.Struct({ projectId: ProjectId });
export type ForgeReadProjectInput = typeof ForgeReadProjectInput.Type;

export const ForgeProject = Schema.Struct({
  projectId: ProjectId,
  members: Schema.Array(ForgeMember),
});

const ForgeCreateMemberInput = Schema.Struct({
  projectId: ProjectId,
  ...ForgeMemberDraft.fields,
  id: Schema.optionalKey(Schema.Never),
  expectedRevision: Schema.optionalKey(Schema.Never),
});
export const ForgeArchiveMemberInput = Schema.Struct({
  projectId: ProjectId,
  id: ForgeMemberId,
  expectedRevision: PositiveInt,
});
export type ForgeArchiveMemberInput = typeof ForgeArchiveMemberInput.Type;

const ForgeUpdateMemberInput = Schema.Struct({
  ...ForgeArchiveMemberInput.fields,
  ...ForgeMemberDraft.fields,
});
export const ForgeUpsertMemberInput = Schema.Union([
  ForgeCreateMemberInput,
  ForgeUpdateMemberInput,
]);
export type ForgeUpsertMemberInput = typeof ForgeUpsertMemberInput.Type;

export class ForgeTeamError extends Schema.TaggedError<ForgeTeamError>()("ForgeTeamError", {
  code: Schema.Literals([
    "project_not_found",
    "member_not_found",
    "member_archived",
    "revision_conflict",
    "model_unavailable",
    "persistence",
  ]),
  currentMember: Schema.optionalKey(ForgeMember),
}) {}
