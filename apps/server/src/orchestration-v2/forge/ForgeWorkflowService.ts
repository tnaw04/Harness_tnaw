import {
  ForgeTeamError,
  ForgeWorkflow,
  ForgeWorkflowError,
  ForgeWorkflowId,
  type ForgePreviewWorkflowInput,
  type ForgeSaveWorkflowInput,
  type ProjectId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as Team from "./ForgeTeamService.ts";

const stepsJson = Schema.fromJsonString(ForgeWorkflow.fields.steps);
const decodeRows = Schema.decodeUnknownEffect(
  Schema.Array(ForgeWorkflow.mapFields((fields) => ({ ...fields, steps: stepsJson }))),
);
const encodeSteps = Schema.encodeEffect(stepsJson);
const persistenceError = () => new ForgeTeamError({ code: "persistence" });

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const team = yield* Team.make;
  const random = yield* SecureRandom.SecureRandom;
  const columns = sql`
    project_id AS "projectId", workflow_id AS id, name,
    steps_json AS steps, revision, updated_at AS "updatedAt"
  `;

  const list = (projectId: ProjectId) =>
    sql`
      SELECT ${columns} FROM forge_workflows
      WHERE project_id = ${projectId}
      ORDER BY name COLLATE NOCASE, workflow_id
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));

  const currentWorkflow = Effect.fn("forge.workflow.current")(function* (
    input: ForgePreviewWorkflowInput,
  ) {
    const [workflow] = yield* sql`
      SELECT ${columns} FROM forge_workflows
      WHERE project_id = ${input.projectId} AND workflow_id = ${input.id}
    `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));
    if (!workflow) return yield* new ForgeWorkflowError({ code: "workflow_not_found" });
    if (workflow.revision !== input.expectedRevision) {
      return yield* new ForgeWorkflowError({
        code: "workflow_revision_conflict",
        currentWorkflow: workflow,
      });
    }
    return workflow;
  });

  const preview = Effect.fn("forge.workflow.preview")(function* (input: ForgePreviewWorkflowInput) {
    const workflow = yield* currentWorkflow(input);
    const recipients = yield* Effect.forEach(workflow.steps, (step) =>
      Effect.gen(function* () {
        const member = yield* team.resolveDelegationMember(input.projectId, step.memberId);
        return yield* team.resolveMember({
          projectId: input.projectId,
          id: member.id,
          expectedRevision: member.revision,
        });
      }),
    );
    return { workflow, recipients };
  });

  const save = (input: ForgeSaveWorkflowInput) =>
    sql
      .withTransaction(
        Effect.gen(function* () {
          if (new Set(input.steps.map((step) => step.id)).size !== input.steps.length) {
            return yield* new ForgeWorkflowError({ code: "duplicate_step" });
          }
          if (input.id !== undefined) yield* currentWorkflow(input);
          yield* Effect.forEach(
            new Set(input.steps.map((step) => step.memberId)),
            (id) => team.resolveDelegationMember(input.projectId, id),
            { discard: true },
          );
          const encoded = yield* encodeSteps(input.steps).pipe(Effect.mapError(persistenceError));
          const updatedAt = DateTime.formatIso(yield* DateTime.now);
          if (input.id === undefined) {
            const id = ForgeWorkflowId.make(yield* random.uuidV4());
            yield* sql`
            INSERT INTO forge_workflows (project_id, workflow_id, name, steps_json, revision, updated_at)
            VALUES (${input.projectId}, ${id}, ${input.name}, ${encoded}, 1, ${updatedAt})
          `.pipe(Effect.mapError(persistenceError));
            return {
              projectId: input.projectId,
              id,
              name: input.name,
              steps: input.steps,
              revision: 1,
              updatedAt,
            } satisfies ForgeWorkflow;
          }
          const [saved] = yield* sql`
          UPDATE forge_workflows SET name = ${input.name}, steps_json = ${encoded},
            revision = revision + 1, updated_at = ${updatedAt}
          WHERE project_id = ${input.projectId} AND workflow_id = ${input.id}
            AND revision = ${input.expectedRevision}
          RETURNING ${columns}
        `.pipe(Effect.flatMap(decodeRows), Effect.mapError(persistenceError));
          if (saved) return saved;
          yield* currentWorkflow(input);
          return yield* persistenceError();
        }),
      )
      .pipe(
        Effect.mapError((error) =>
          error._tag === "ForgeTeamError" || error._tag === "ForgeWorkflowError"
            ? error
            : persistenceError(),
        ),
      );

  return { list, save, preview };
});
