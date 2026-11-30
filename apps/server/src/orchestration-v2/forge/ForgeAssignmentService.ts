import {
  CommandId,
  ForgeAssignment,
  ForgeAssignmentId,
  ForgeMember,
  ForgeTeamError,
  ThreadId,
  type ForgeAssignInput,
  type ForgeAssignmentReceipt,
  type ProjectId,
} from "@t3tools/contracts";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerSettings from "../../serverSettings.ts";
import * as ThreadLaunch from "../ThreadLaunchService.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";
import * as Team from "./ForgeTeamService.ts";

const snapshot = Schema.fromJsonString(ForgeMember);
const decodeRows = Schema.decodeUnknownEffect(
  Schema.Array(ForgeAssignment.mapFields((fields) => ({ ...fields, member: snapshot }))),
);
const encodeSnapshot = Schema.encodeEffect(snapshot);
const persistenceError = () => new ForgeTeamError({ code: "persistence" });

function receipt(assignment: ForgeAssignment): ForgeAssignmentReceipt {
  return { assignmentId: assignment.assignmentId, threadId: assignment.threadId };
}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const random = yield* SecureRandom.SecureRandom;
  const team = yield* Team.make;
  const settings = yield* ServerSettings.ServerSettingsService;
  const threads = yield* ThreadManagement.ThreadManagementService;
  const columns = sql`
    assignment_id AS "assignmentId", thread_id AS "threadId", member_snapshot_json AS member,
    brief, retry_of AS "retryOf", created_at AS "createdAt", runtime_mode AS "runtimeMode",
    launch_status AS "launchStatus"
  `;

  const list = (projectId: ProjectId) =>
    sql`
      SELECT ${columns} FROM forge_assignments WHERE project_id = ${projectId}
      ORDER BY created_at DESC, assignment_id
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));

  const assign = (input: ForgeAssignInput) =>
    sql
      .withTransaction(
        Effect.gen(function* () {
          const previous = yield* sql`
          SELECT ${columns} FROM forge_assignments
          WHERE project_id = ${input.projectId} AND request_id = ${input.requestId}
        `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));
          const existing = previous[0];
          if (existing) {
            if (
              existing.member.id !== input.memberId ||
              existing.member.revision !== input.expectedMemberRevision ||
              existing.brief !== input.brief ||
              existing.retryOf !== (input.retryOf ?? null)
            ) {
              return yield* new ForgeTeamError({ code: "request_conflict" });
            }
            return receipt(existing);
          }

          const member = yield* team.resolveMember({
            projectId: input.projectId,
            id: input.memberId,
            expectedRevision: input.expectedMemberRevision,
          });
          if (input.retryOf !== undefined) {
            const parent = yield* sql<{ assignment_id: string }>`
            SELECT assignment_id FROM forge_assignments
            WHERE project_id = ${input.projectId} AND assignment_id = ${input.retryOf}
          `.pipe(Effect.mapError(persistenceError));
            if (parent.length === 0)
              return yield* new ForgeTeamError({ code: "assignment_not_found" });
          }
          const id = yield* random.uuidV4();
          const runtimeMode = resolveProjectSettings(
            yield* settings.getSettings.pipe(Effect.mapError(persistenceError)),
            input.projectId,
          ).settings.defaultRuntimeMode;
          const assignment: ForgeAssignment = {
            assignmentId: ForgeAssignmentId.make(id),
            threadId: ThreadId.make(`forge-${id}`),
            member,
            brief: input.brief,
            retryOf: input.retryOf ?? null,
            createdAt: DateTime.formatIso(yield* DateTime.now),
            runtimeMode,
            launchStatus: "queued",
          };
          const encoded = yield* encodeSnapshot(member).pipe(Effect.mapError(persistenceError));
          yield* sql`
          INSERT INTO forge_assignments (
            assignment_id, project_id, thread_id, request_id, member_snapshot_json,
            brief, retry_of, created_at, runtime_mode, launch_status
          ) VALUES (
            ${assignment.assignmentId}, ${input.projectId}, ${assignment.threadId},
            ${input.requestId}, ${encoded}, ${assignment.brief}, ${assignment.retryOf},
            ${assignment.createdAt}, ${assignment.runtimeMode}, 'queued'
          )
        `.pipe(Effect.mapError(persistenceError));
          return receipt(assignment);
        }),
      )
      .pipe(
        Effect.mapError((error) => (error._tag === "ForgeTeamError" ? error : persistenceError())),
      );

  const launchPending = Effect.gen(function* () {
    const threadLaunch = yield* ThreadLaunch.ThreadLaunchService;
    const pending = yield* sql`
      SELECT ${columns} FROM forge_assignments
      WHERE launch_status = 'queued' ORDER BY created_at, assignment_id LIMIT 20
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));

    yield* Effect.forEach(
      pending,
      (assignment) => {
        const { member, brief } = assignment;
        const message = [
          `Role: ${member.roleLabel}`,
          ...(member.instructions ? [member.instructions] : []),
          `Task:\n${brief}`,
        ].join("\n\n");
        return threadLaunch
          .launch({
            commandId: CommandId.make(`forge:${assignment.assignmentId}`),
            threadId: assignment.threadId,
            projectId: member.projectId,
            title: brief.split(/\r?\n/, 1)[0]!.slice(0, 100),
            modelSelection: member.modelSelection,
            runtimeMode: assignment.runtimeMode,
            interactionMode: "default",
            workspaceStrategy: { type: "root" },
            initialMessage: { text: message, attachments: [] },
            createdBy: "user",
            creationSource: "web",
          })
          .pipe(
            Effect.as("launched" as const),
            // The thread and its first message share a launch claim. If the post-commit
            // projection read failed, a durable thread still means the launch succeeded.
            Effect.catch(() =>
              threads.getThreadShell(assignment.threadId).pipe(
                Effect.map((thread) => (thread ? ("launched" as const) : ("failed" as const))),
                Effect.mapError(persistenceError),
              ),
            ),
            Effect.flatMap((status) =>
              sql`
          UPDATE forge_assignments SET launch_status = ${status}
          WHERE assignment_id = ${assignment.assignmentId} AND launch_status = 'queued'
        `.pipe(Effect.mapError(persistenceError)),
            ),
          );
      },
      { discard: true },
    );
  });

  return { assign, list, launchPending };
});
