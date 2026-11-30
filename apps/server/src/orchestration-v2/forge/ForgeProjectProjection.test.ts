import { assert, it } from "@effect/vitest";
import { NodeId, ProjectId, ThreadId, type OrchestrationV2StoredEvent } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import * as Sqlite from "../../persistence/Sqlite.ts";
import * as OrchestrationEvents from "../../persistence/OrchestrationEventStore.ts";
import * as ThreadManagement from "../ThreadManagementService.ts";
import * as Projection from "./ForgeProjectProjection.ts";

const projectId = ProjectId.make("forge");
const otherProjectId = ProjectId.make("other");
const parentId = ThreadId.make("parent");
const childId = ThreadId.make("child");
const foreignId = ThreadId.make("foreign-child");
const taskId = NodeId.make("forge-task");
const unmatchedTaskId = NodeId.make("unmatched-task");
const foreignTaskId = NodeId.make("foreign-task");
const now = "2026-11-30T00:00:00.000Z";
const instant = DateTime.makeUnsafe(now);
const matched = { forgeMember: { id: "bot-review", name: "Reviewer" }, title: "Review" };

const event = (sequence: number, id: NodeId): OrchestrationV2StoredEvent =>
  ({
    sequence,
    event: {
      threadId: parentId,
      type: "subagent.updated",
      payload: {
        id,
        origin: "app_owned",
        status: "running",
        startedAt: instant,
        updatedAt: instant,
      },
    },
  }) as OrchestrationV2StoredEvent;

it.effect("reads only its project and flags new handoffs separately from replay", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const [id, project, title] of [
      [parentId, projectId, "Parent session"],
      [childId, projectId, "Child session"],
      [foreignId, otherProjectId, "Foreign session"],
    ] as const) {
      yield* sql`
        INSERT INTO orchestration_v2_projection_threads
          (thread_id, project_id, title, default_provider, provider_instance_id, runtime_mode,
           interaction_mode, created_at, updated_at, payload_json)
        VALUES (${id}, ${project}, ${title}, 'codex', 'codex', 'full-access', 'default', ${now}, ${now}, '{}')
      `;
    }
    for (const [id, child, payload] of [
      [taskId, childId, matched],
      [foreignTaskId, foreignId, matched],
      [unmatchedTaskId, childId, {}],
    ] as const) {
      yield* sql`
        INSERT INTO orchestration_v2_projection_subagents
          (subagent_id, thread_id, parent_node_id, provider, child_thread_id, origin,
           status, started_at, updated_at, payload_json)
        VALUES (${id}, ${parentId}, 'root', 'codex', ${child}, 'app_owned',
          'running', ${now}, ${now}, ${JSON.stringify(payload)})
      `;
    }
    const snapshot = JSON.stringify({ id: "bot-write", name: "Writer" });
    yield* sql`
      INSERT INTO forge_assignments
        (assignment_id, project_id, thread_id, request_id, member_snapshot_json, brief,
         created_at, runtime_mode, launch_status)
      VALUES ('assignment', ${projectId}, ${parentId}, 'request', ${snapshot}, 'Write', ${now},
        'full-access', 'launched')
    `;
    const projection = yield* Projection.make;
    const { cursor, handoffs } = yield* projection.read(projectId);
    assert.equal(cursor, 8);
    assert.deepEqual(handoffs.map((item) => item.id).sort(), [taskId, unmatchedTaskId].sort());
    const selected = handoffs.find((item) => item.id === taskId);
    assert.equal(selected?.sourceMemberId, "bot-write");
    assert.equal(selected?.targetMemberId, "bot-review");
    assert.equal(selected?.sourceLabel, "Writer");
    assert.equal(selected?.targetLabel, "Reviewer");
    assert.equal(
      handoffs.find((item) => item.id === unmatchedTaskId)?.targetLabel,
      "Child session",
    );
    const updates = yield* projection
      .watch({ projectId, afterSequence: 5 })
      .pipe(Stream.runCollect);
    assert.deepEqual(
      updates.map((update) => [update.sequence, update.type === "handoff" && update.live]),
      [
        [7, false],
        [9, true],
      ],
    );
    const reset = yield* projection.watch({ projectId, afterSequence: 99 }).pipe(Stream.runCollect);
    assert.deepEqual(
      reset.map((update) => [update.type, update.sequence]),
      [
        ["reset", 8],
        ["handoff", 9],
      ],
    );

    yield* sql`
      WITH RECURSIVE history(n) AS (
        VALUES (1) UNION ALL SELECT n + 1 FROM history WHERE n < 101
      )
      INSERT INTO orchestration_v2_projection_subagents
        (subagent_id, thread_id, parent_node_id, provider, child_thread_id, origin,
         status, started_at, updated_at, payload_json)
      SELECT printf('settled-%03d', n), ${parentId}, 'root', 'codex', ${childId}, 'app_owned',
        'completed', '2026-12-01T00:00:00.000Z', '2026-12-01T00:00:00.000Z', '{}'
      FROM history
    `;
    const activity = (yield* projection.read(projectId)).handoffs;
    assert.deepEqual(
      activity.filter((handoff) => handoff.status === "active").map((handoff) => handoff.id),
      [taskId, unmatchedTaskId],
    );
    const history = activity.filter((handoff) => handoff.status === "completed");
    assert.equal(history.length, 100);
    assert.equal(history.at(-1)?.id, "settled-100");
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Sqlite.layerMemory,
        Layer.mock(OrchestrationEvents.OrchestrationEventStore)({
          latestAgentSequence: () => Effect.succeed(8),
          prunedThroughSequence: Effect.succeed(4),
        }),
        Layer.mock(ThreadManagement.ThreadManagementService)({
          streamStoredEventsFrom: (input) =>
            Stream.fromIterable(
              [event(7, taskId), event(8, foreignTaskId), event(9, unmatchedTaskId)].filter(
                (record) => record.sequence > (input?.afterSequence ?? 0),
              ),
            ),
        }),
      ),
    ),
  ),
);
