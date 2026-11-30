import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`ALTER TABLE forge_assignments ADD COLUMN workflow_context TEXT`;
  yield* sql`ALTER TABLE forge_assignments ADD COLUMN workflow_request_id TEXT`;
  yield* sql`
    CREATE UNIQUE INDEX forge_assignments_workflow_request_idx
    ON forge_assignments(project_id, workflow_request_id) WHERE workflow_request_id IS NOT NULL
  `;
  yield* sql`ALTER TABLE forge_assignments ADD COLUMN launch_cancelled INTEGER NOT NULL DEFAULT 0`;
  yield* sql`
    CREATE TABLE forge_workflow_runs (
      project_id TEXT NOT NULL,
      run_id TEXT NOT NULL,
      status TEXT NOT NULL,
      revision INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      pending_stop_thread_id TEXT,
      pending_stop_attempt INTEGER NOT NULL DEFAULT 1,
      state_json TEXT NOT NULL,
      PRIMARY KEY (project_id, run_id)
    )
  `;
  yield* sql`
    CREATE INDEX forge_workflow_runs_project_updated_idx
    ON forge_workflow_runs(project_id, updated_at DESC, run_id)
  `;
  yield* sql`
    CREATE INDEX forge_workflow_runs_pending_idx
    ON forge_workflow_runs(updated_at, run_id) WHERE status = 'running' OR pending_stop_thread_id IS NOT NULL
  `;
  yield* sql`
    CREATE TABLE forge_workflow_requests (
      project_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      request_json TEXT NOT NULL,
      response_json TEXT NOT NULL,
      PRIMARY KEY (project_id, request_id)
    )
  `;
});
