import {
  ForgeHandoff,
  ForgeTeamError,
  type ForgeHandoffUpdate,
  type ForgeWatchProjectInput,
  type NodeId,
  type ProjectId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import * as OrchestrationEvents from "../../persistence/OrchestrationEventStore.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";

const decodeHandoffs = Schema.decodeUnknownEffect(Schema.Array(ForgeHandoff));
const persistenceError = () => new ForgeTeamError({ code: "persistence" });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const events = yield* OrchestrationEvents.OrchestrationEventStore;
  const threads = yield* ThreadManagement.ThreadManagementService;

  const handoffsFor = (projectId: ProjectId, taskId?: NodeId) =>
    sql`
      WITH handoffs AS (
        SELECT task.subagent_id AS id, parent.thread_id AS "sourceThreadId",
          child.thread_id AS "targetThreadId",
          COALESCE(
            json_extract(assignment.member_snapshot_json, '$.id'),
            json_extract(parent_task.payload_json, '$.forgeMember.id')
          ) AS "sourceMemberId",
          json_extract(task.payload_json, '$.forgeMember.id') AS "targetMemberId",
          COALESCE(
            json_extract(assignment.member_snapshot_json, '$.name'),
            json_extract(parent_task.payload_json, '$.forgeMember.name'),
            parent.title
          ) AS "sourceLabel",
          COALESCE(json_extract(task.payload_json, '$.forgeMember.name'), child.title) AS "targetLabel",
          substr(COALESCE(json_extract(task.payload_json, '$.title'), child.title), 1, 160) AS "goalSummary",
          CASE task.status
            WHEN 'completed' THEN 'completed'
            WHEN 'failed' THEN 'error'
            WHEN 'cancelled' THEN 'error'
            WHEN 'interrupted' THEN 'error'
            ELSE 'active'
          END AS status,
          COALESCE(task.started_at, child.created_at) AS "createdAt",
          task.updated_at AS "updatedAt"
        FROM orchestration_v2_projection_threads AS parent
        JOIN orchestration_v2_projection_subagents AS task ON task.thread_id = parent.thread_id
        JOIN orchestration_v2_projection_threads AS child
          ON child.thread_id = task.child_thread_id AND child.project_id = parent.project_id
        LEFT JOIN forge_assignments AS assignment
          ON assignment.thread_id = parent.thread_id AND assignment.project_id = parent.project_id
        LEFT JOIN orchestration_v2_projection_subagents AS parent_task
          ON parent_task.subagent_id = (
            SELECT known.subagent_id
            FROM orchestration_v2_projection_subagents AS known
            JOIN orchestration_v2_projection_threads AS known_parent
              ON known_parent.thread_id = known.thread_id AND known_parent.project_id = parent.project_id
            WHERE known.child_thread_id = parent.thread_id AND known.origin = 'app_owned'
              AND json_extract(known.payload_json, '$.forgeMember.id') IS NOT NULL
            ORDER BY known.started_at, known.subagent_id LIMIT 1
          )
        WHERE parent.project_id = ${projectId} AND task.origin = 'app_owned'
          AND parent.deleted_at IS NULL AND child.deleted_at IS NULL
          ${taskId === undefined ? sql`` : sql`AND task.subagent_id = ${taskId}`}
      )
      SELECT * FROM handoffs WHERE status = 'active'
      UNION ALL
      SELECT * FROM (
        SELECT * FROM handoffs WHERE status <> 'active'
        ORDER BY "createdAt" DESC, id
        LIMIT 100
      )
      ORDER BY "createdAt" DESC, id
    `.pipe(Effect.flatMap(decodeHandoffs), Effect.mapError(persistenceError));

  const read = Effect.fn("forge.activity.read")(function* (projectId: ProjectId) {
    // A commit after the watermark can appear in both the snapshot and replay.
    const cursor = yield* events.latestAgentSequence().pipe(Effect.mapError(persistenceError));
    const handoffs = yield* handoffsFor(projectId);
    return { cursor, handoffs };
  });

  const watch = ({ projectId, afterSequence }: ForgeWatchProjectInput) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const [current, floor] = yield* Effect.all([
          events.latestAgentSequence(),
          events.prunedThroughSequence,
        ]).pipe(Effect.mapError(persistenceError));
        const reset =
          afterSequence === 0 || afterSequence < floor || afterSequence > current
            ? yield* read(projectId)
            : undefined;
        const liveAfter = reset?.cursor ?? current;
        const updates = threads
          .streamStoredEventsFrom({
            afterSequence: reset?.cursor ?? afterSequence,
            eventType: "subagent.updated",
          })
          .pipe(
            Stream.mapError(persistenceError),
            Stream.flatMap((stored): Stream.Stream<ForgeHandoffUpdate, ForgeTeamError> => {
              const { event, sequence } = stored;
              if (event.type !== "subagent.updated" || event.payload.origin !== "app_owned") {
                return Stream.empty;
              }
              const { startedAt, updatedAt, status } = event.payload;
              const live =
                sequence > liveAfter &&
                status === "running" &&
                startedAt !== null &&
                DateTime.toEpochMillis(startedAt) === DateTime.toEpochMillis(updatedAt);
              return Stream.fromEffect(handoffsFor(projectId, event.payload.id)).pipe(
                Stream.flatMap(Stream.fromIterable),
                Stream.map((handoff) => ({ type: "handoff", sequence, handoff, live })),
              );
            }),
          );
        return reset === undefined
          ? updates
          : Stream.concat(
              Stream.succeed<ForgeHandoffUpdate>({
                type: "reset",
                sequence: reset.cursor,
                handoffs: reset.handoffs,
              }),
              updates,
            );
      }),
    );

  return { read, watch };
});
