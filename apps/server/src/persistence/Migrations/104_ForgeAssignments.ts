import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE forge_assignments (
      assignment_id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      thread_id TEXT UNIQUE NOT NULL,
      request_id TEXT NOT NULL,
      member_snapshot_json TEXT NOT NULL,
      brief TEXT NOT NULL,
      retry_of TEXT,
      created_at TEXT NOT NULL,
      runtime_mode TEXT NOT NULL,
      launch_status TEXT NOT NULL CHECK (launch_status IN ('queued', 'launched', 'failed')),
      UNIQUE (project_id, request_id)
    )
  `;
  yield* sql`
    CREATE INDEX forge_assignments_project_created_idx
    ON forge_assignments(project_id, created_at DESC, assignment_id)
  `;
  yield* sql`
    CREATE INDEX forge_assignments_pending_idx
    ON forge_assignments(created_at, assignment_id) WHERE launch_status = 'queued'
  `;
});
