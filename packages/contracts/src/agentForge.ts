import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  IsoDateTime,
  NodeId,
  NonNegativeInt,
  PositiveInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { RuntimeMode } from "./providerPolicy.ts";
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

export const ForgeMemberIdentity = Schema.Struct({
  id: ForgeMember.fields.id,
  name: ForgeMember.fields.name,
});

export const isForgeProviderReady = (provider: ServerProvider): boolean =>
  isProviderAvailable(provider) &&
  provider.enabled &&
  provider.installed &&
  provider.status !== "error" &&
  provider.status !== "disabled" &&
  provider.auth.status !== "unauthenticated";

export const ForgeReadProjectInput = Schema.Struct({ projectId: ProjectId });
export type ForgeReadProjectInput = typeof ForgeReadProjectInput.Type;

export const ForgeAssignmentId = TrimmedNonEmptyString.check(Schema.isMaxLength(64)).pipe(
  Schema.brand("ForgeAssignmentId"),
);
export type ForgeAssignmentId = typeof ForgeAssignmentId.Type;

export const ForgeAssignInput = Schema.Struct({
  projectId: ProjectId,
  memberId: ForgeMemberId,
  expectedMemberRevision: PositiveInt,
  requestId: TrimmedNonEmptyString.check(Schema.isMaxLength(128)),
  brief: TrimmedNonEmptyString.check(Schema.isMaxLength(8_000)),
  retryOf: Schema.optionalKey(ForgeAssignmentId),
});
export type ForgeAssignInput = typeof ForgeAssignInput.Type;

export const ForgeAssignmentReceipt = Schema.Struct({
  assignmentId: ForgeAssignmentId,
  threadId: ThreadId,
});
export type ForgeAssignmentReceipt = typeof ForgeAssignmentReceipt.Type;

export const ForgeAssignment = Schema.Struct({
  ...ForgeAssignmentReceipt.fields,
  requestId: Schema.optionalKey(ForgeAssignInput.fields.requestId),
  member: ForgeMember,
  brief: ForgeAssignInput.fields.brief,
  retryOf: Schema.NullOr(ForgeAssignmentId),
  createdAt: IsoDateTime,
  runtimeMode: RuntimeMode,
  launchStatus: Schema.Literals(["queued", "launched", "failed"]),
});
export type ForgeAssignment = typeof ForgeAssignment.Type;

export const ForgeHandoff = Schema.Struct({
  id: NodeId,
  sourceMemberId: Schema.NullOr(ForgeMemberId),
  targetMemberId: Schema.NullOr(ForgeMemberId),
  sourceThreadId: ThreadId,
  targetThreadId: ThreadId,
  sourceLabel: Schema.String,
  targetLabel: Schema.String,
  goalSummary: Schema.String,
  status: Schema.Literals(["active", "completed", "error"]),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type ForgeHandoff = typeof ForgeHandoff.Type;

export const ForgeWatchProjectInput = Schema.Struct({
  projectId: ProjectId,
  afterSequence: NonNegativeInt,
});
export type ForgeWatchProjectInput = typeof ForgeWatchProjectInput.Type;

export const ForgeHandoffUpdate = Schema.Union([
  Schema.Struct({
    type: Schema.Literal("handoff"),
    sequence: NonNegativeInt,
    live: Schema.Boolean,
    handoff: ForgeHandoff,
  }),
  Schema.Struct({
    type: Schema.Literal("reset"),
    sequence: NonNegativeInt,
    handoffs: Schema.Array(ForgeHandoff),
  }),
]);
export type ForgeHandoffUpdate = typeof ForgeHandoffUpdate.Type;

export const ForgeProject = Schema.Struct({
  projectId: ProjectId,
  members: Schema.Array(ForgeMember),
  assignments: Schema.Array(ForgeAssignment).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  handoffs: Schema.Array(ForgeHandoff).pipe(Schema.withDecodingDefault(Effect.succeed([]))),
  cursor: Schema.optionalKey(NonNegativeInt),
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
    "request_conflict",
    "assignment_not_found",
    "persistence",
  ]),
  currentMember: Schema.optionalKey(ForgeMember),
}) {}
