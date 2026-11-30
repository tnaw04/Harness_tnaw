import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE forge_members (
      project_id TEXT NOT NULL,
      member_id TEXT NOT NULL,
      name TEXT NOT NULL,
      role_label TEXT NOT NULL,
      instructions TEXT NOT NULL,
      sprite_id TEXT NOT NULL,
      model_selection_json TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK (revision > 0),
      archived_at TEXT,
      PRIMARY KEY (project_id, member_id)
    ) WITHOUT ROWID
  `;
});
