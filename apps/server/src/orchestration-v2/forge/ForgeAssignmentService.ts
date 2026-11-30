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
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as ProjectService from "../../project/ProjectService.ts";
import * as ServerSettings from "../../serverSettings.ts";
import * as Orchestrator from "../Orchestrator.ts";
import * as ThreadLaunch from "../ThreadLaunchService.ts";
import * as Team from "./ForgeTeamService.ts";

const snapshot = Schema.fromJsonString(ForgeMember);
const decodeRows = Schema.decodeUnknownEffect(
  Schema.Array(
    ForgeAssignment.mapFields((fields) => ({
      ...fields,
      member: snapshot,
      launchCancelled: Schema.Literals([0, 1]),
    })),
  ),
);
const decodeInternalRows = Schema.decodeUnknownEffect(
  Schema.Array(
    ForgeAssignment.mapFields((fields) => ({
      ...fields,
      member: snapshot,
      workflowContext: Schema.NullOr(Schema.String),
    })),
  ),
);
const encodeSnapshot = Schema.encodeEffect(snapshot);
const persistenceError = () => new ForgeTeamError({ code: "persistence" });
const launchBatchSize = 20;
const isTerminalLaunchCause = Schema.is(
  Schema.Union([
    ProjectService.ProjectNotFoundError,
    Orchestrator.OrchestratorCommandPreviouslyRejectedError,
    Orchestrator.OrchestratorCommandIdConflictError,
    Orchestrator.OrchestratorRuntimeModeAboveCeilingError,
  ]),
);

function receipt(assignment: ForgeAssignment): ForgeAssignmentReceipt {
  return { assignmentId: assignment.assignmentId, threadId: assignment.threadId };
}

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const random = yield* SecureRandom.SecureRandom;
  const team = yield* Team.make;
  const settings = yield* ServerSettings.ServerSettingsService;
  const launchCursor = yield* Ref.make<Pick<ForgeAssignment, "createdAt" | "assignmentId"> | null>(
    null,
  );
  const columns = sql`
    assignment_id AS "assignmentId", thread_id AS "threadId", request_id AS "requestId",
    member_snapshot_json AS member,
    brief, retry_of AS "retryOf", created_at AS "createdAt", runtime_mode AS "runtimeMode",
    launch_status AS "launchStatus", launch_cancelled AS "launchCancelled"
  `;

  const list = (projectId: ProjectId) =>
    sql`
      SELECT ${columns} FROM forge_assignments WHERE project_id = ${projectId}
      ORDER BY created_at DESC, assignment_id
    `.pipe(
      Effect.flatMap(decodeRows),
      Effect.map((rows) =>
        rows.map(({ launchCancelled, ...assignment }): ForgeAssignment =>
          launchCancelled === 1
            ? { ...assignment, launchStatus: "failed", cancelled: true }
            : assignment,
        ),
      ),
      Effect.mapError(persistenceError),
    );

  const launchStatus = (projectId: ProjectId, assignmentId: ForgeAssignmentId) =>
    sql<{ readonly launchStatus: ForgeAssignment["launchStatus"] | "cancelled" }>`
      SELECT CASE WHEN launch_cancelled = 1 THEN 'cancelled' ELSE launch_status END AS "launchStatus"
      FROM forge_assignments WHERE project_id = ${projectId} AND assignment_id = ${assignmentId}
    `.pipe(
      Effect.map((rows) => rows[0]?.launchStatus),
      Effect.mapError(persistenceError),
    );

  const cancelPending = (projectId: ProjectId, assignmentId: ForgeAssignmentId) =>
    sql`
      UPDATE forge_assignments SET launch_cancelled = 1
      WHERE project_id = ${projectId} AND assignment_id = ${assignmentId} AND launch_status = 'queued'
    `.pipe(Effect.asVoid, Effect.mapError(persistenceError));

  const assign = (input: ForgeAssignInput, workflowContext: string | null = null) =>
    sql
      .withTransaction(
        Effect.gen(function* () {
          const request =
            workflowContext === null
              ? sql`request_id = ${input.requestId}`
              : sql`workflow_request_id = ${input.requestId}`;
          const previous = yield* sql`
          SELECT ${columns}, workflow_context AS "workflowContext" FROM forge_assignments
          WHERE project_id = ${input.projectId} AND ${request}
        `.pipe(Effect.flatMap(decodeInternalRows), Effect.mapError(persistenceError));
          const existing = previous[0];
          if (existing) {
            if (
              existing.member.id !== input.memberId ||
              existing.member.revision !== input.expectedMemberRevision ||
              existing.brief !== input.brief ||
              existing.workflowContext !== workflowContext ||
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
            brief, retry_of, created_at, runtime_mode, launch_status, workflow_context, workflow_request_id
          ) VALUES (
            ${assignment.assignmentId}, ${input.projectId}, ${assignment.threadId},
            ${workflowContext === null ? input.requestId : id}, ${encoded}, ${assignment.brief}, ${assignment.retryOf},
            ${assignment.createdAt}, ${assignment.runtimeMode}, 'queued', ${workflowContext},
            ${workflowContext === null ? null : input.requestId}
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
    const cursor = yield* Ref.get(launchCursor);
    const pending = yield* sql`
      SELECT ${columns}, workflow_context AS "workflowContext" FROM forge_assignments
      WHERE launch_status = 'queued' AND launch_cancelled = 0
        ${cursor === null ? sql`` : sql`AND (created_at, assignment_id) > (${cursor.createdAt}, ${cursor.assignmentId})`}
      ORDER BY created_at, assignment_id LIMIT ${launchBatchSize}
    `.pipe(Effect.flatMap(decodeInternalRows), Effect.mapError(persistenceError));
    // An assignment waiting on a retry cannot keep later work out of the next scan.
    const last = pending.length === launchBatchSize ? pending.at(-1) : undefined;
    yield* Ref.set(
      launchCursor,
      last ? { createdAt: last.createdAt, assignmentId: last.assignmentId } : null,
    );

    yield* Effect.forEach(
      pending,
      Effect.fnUntraced(function* (assignment) {
        const { member, brief, workflowContext } = assignment;
        if ((yield* launchStatus(member.projectId, assignment.assignmentId)) !== "queued") return;

        const message = [
          `Role: ${member.roleLabel}`,
          ...(member.instructions ? [member.instructions] : []),
          `Task:\n${brief}`,
          ...(workflowContext === null ? [] : [workflowContext]),
        ].join("\n\n");
        yield* threadLaunch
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
            resumePreparationOnInterrupt: true,
            createdBy: "user",
            creationSource: "web",
          })
          .pipe(
            Effect.match({
              onSuccess: ({ projection }) => {
                const initialRun = projection.runs.find((run) => run.ordinal === 1);
                return initialRun === undefined || initialRun.status === "preparing"
                  ? ("queued" as const)
                  : ("launched" as const);
              },
              onFailure: (error) => {
                if (error._tag === "ThreadManagementProviderInstanceDisabledError")
                  return "failed" as const;
                return isTerminalLaunchCause(error.cause)
                  ? ("failed" as const)
                  : ("queued" as const);
              },
            }),
            Effect.flatMap((status) =>
              status === "queued"
                ? Effect.void
                : sql`
                    UPDATE forge_assignments SET launch_status = ${status}
                    WHERE project_id = ${member.projectId} AND assignment_id = ${assignment.assignmentId}
                      AND launch_status = 'queued' AND launch_cancelled = 0
                  `.pipe(Effect.mapError(persistenceError)),
            ),
          );
      }),
      { discard: true },
    );
  });

  return { assign, list, launchStatus, cancelPending, launchPending };
});
