import {
  CommandId,
  ForgeTeamError,
  ForgeWorkflowError,
  ForgeWorkflowRun,
  ForgeWorkflowRunId,
  PositiveInt,
  ThreadId,
  type ForgeAdvanceWorkflowInput,
  type ForgeStartWorkflowInput,
  type ForgeWorkflowAttempt,
  type ForgeWorkflowRecipient,
  type OrchestrationV2TurnItem,
  type ProjectId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as ThreadManagement from "../ThreadManagementService.ts";
import * as Assignments from "./ForgeAssignmentService.ts";
import * as Team from "./ForgeTeamService.ts";
import * as Workflows from "./ForgeWorkflowService.ts";

const runJson = Schema.fromJsonString(ForgeWorkflowRun);
const encodeRun = Schema.encodeEffect(runJson);
const decodeRuns = Schema.decodeUnknownEffect(Schema.Array(Schema.Struct({ run: runJson })));
const decodePendingRuns = Schema.decodeUnknownEffect(
  Schema.Array(
    Schema.Struct({
      run: runJson,
      stopThreadId: Schema.NullOr(ThreadId),
      stopAttempt: PositiveInt,
    }),
  ),
);
const decodeRequests = Schema.decodeUnknownEffect(
  Schema.Array(Schema.Struct({ request: Schema.String, run: runJson })),
);
const persistenceError = () => new ForgeTeamError({ code: "persistence" });
const resultLimit = 2_000;
const unavailableRecipientErrors = new Set<ForgeTeamError["code"]>([
  "member_not_found",
  "member_archived",
  "revision_conflict",
  "model_unavailable",
  "project_not_found",
]);
type AssistantTurnItem = Extract<OrchestrationV2TurnItem, { readonly type: "assistant_message" }>;

export const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const random = yield* SecureRandom.SecureRandom;
  const team = yield* Team.make;
  const workflows = yield* Workflows.make;
  const assignments = yield* Assignments.make;
  const threads = yield* ThreadManagement.ThreadManagementService;

  const list = (projectId: ProjectId) =>
    sql`
      SELECT state_json AS run FROM forge_workflow_runs
      WHERE project_id = ${projectId}
      ORDER BY updated_at DESC, run_id
    `.pipe(
      Effect.flatMap(decodeRuns),
      Effect.map((rows) => rows.map(({ run }) => run)),
      Effect.mapError(persistenceError),
    );

  const find = (projectId: ProjectId, runId: ForgeWorkflowRunId) =>
    sql`
      SELECT state_json AS run FROM forge_workflow_runs
      WHERE project_id = ${projectId} AND run_id = ${runId}
    `.pipe(
      Effect.flatMap(decodeRuns),
      Effect.map((rows) => rows[0]?.run),
      Effect.mapError(persistenceError),
    );

  // Reservation of the assignment and the new run state share the same transaction.
  const save = Effect.fnUntraced(function* (run: ForgeWorkflowRun, stopThreadId: ThreadId | null) {
    const json = yield* encodeRun(run);
    yield* sql`
      INSERT INTO forge_workflow_runs (
        project_id, run_id, status, revision, updated_at, pending_stop_thread_id, state_json
      ) VALUES (
        ${run.projectId}, ${run.id}, ${run.status}, ${run.revision}, ${run.updatedAt},
        ${stopThreadId}, ${json}
      )
      ON CONFLICT (project_id, run_id) DO UPDATE SET
        status = excluded.status, revision = excluded.revision, updated_at = excluded.updated_at,
        pending_stop_thread_id = excluded.pending_stop_thread_id, state_json = excluded.state_json
    `;
    return json;
  }, Effect.mapError(persistenceError));

  const mutate = (
    input: { readonly projectId: ProjectId; readonly requestId: string },
    request: string,
    operation: Effect.Effect<
      { readonly run: ForgeWorkflowRun; readonly stopThreadId?: ThreadId | null },
      ForgeTeamError | ForgeWorkflowError
    >,
  ) =>
    sql
      .withTransaction(
        Effect.gen(function* () {
          yield* team.requireProject(input.projectId);
          const [existing] = yield* sql`
          SELECT request_json AS request, response_json AS run FROM forge_workflow_requests
          WHERE project_id = ${input.projectId} AND request_id = ${input.requestId}
        `.pipe(Effect.flatMap(decodeRequests), Effect.mapError(persistenceError));
          if (existing !== undefined) {
            if (existing.request !== request) {
              return yield* new ForgeTeamError({ code: "request_conflict" });
            }
            return existing.run;
          }
          const { run, stopThreadId } = yield* operation;
          const response = yield* save(run, stopThreadId ?? null);
          yield* sql`
          INSERT INTO forge_workflow_requests (project_id, request_id, request_json, response_json)
          VALUES (${input.projectId}, ${input.requestId}, ${request}, ${response})
        `.pipe(Effect.mapError(persistenceError));
          return run;
        }),
      )
      .pipe(Effect.mapError((error) => (error._tag === "SqlError" ? persistenceError() : error)));

  const scheduleAttempt = Effect.fn("forge.workflow.scheduleAttempt")(function* (
    run: ForgeWorkflowRun,
    stepIndex: number,
    replacement?: ForgeWorkflowRecipient,
  ) {
    const step = run.workflowSnapshot.workflow.steps[stepIndex];
    const recipient = run.workflowSnapshot.recipients[stepIndex];
    if (step === undefined || recipient === undefined) return yield* persistenceError();

    const previous = run.attempts.findLast((attempt) => attempt.stepId === step.id);
    const member =
      replacement === undefined
        ? (previous?.member ?? recipient)
        : yield* team.resolveMember({
            projectId: run.projectId,
            id: replacement.memberId,
            expectedRevision: replacement.expectedMemberRevision,
          });
    const attemptNumber = (previous?.attempt ?? 0) + 1;
    const retryOf = run.attempts.findLast(
      (attempt) => attempt.stepId === step.id && attempt.assignmentId !== null,
    )?.assignmentId;
    const priorStep = run.workflowSnapshot.workflow.steps[stepIndex - 1];
    const result = run.attempts.findLast(
      (attempt) => attempt.stepId === priorStep?.id && attempt.status === "succeeded",
    );
    const context = [
      `Workflow step ${stepIndex + 1}: ${step.name}`,
      step.instructions,
      ...(result === undefined
        ? []
        : [`Previous step result (thread ${result.threadId}):\n${result.resultSummary ?? ""}`]),
    ]
      .filter(Boolean)
      .join("\n\n");
    const accepted = yield* assignments
      .assign(
        {
          projectId: run.projectId,
          memberId: member.id,
          expectedMemberRevision: member.revision,
          requestId: `workflow:${run.id}:${step.id}:${attemptNumber}`,
          brief: run.brief,
          ...(retryOf == null ? {} : { retryOf }),
        },
        context,
      )
      .pipe(
        Effect.catchIf(
          (error) => replacement === undefined && unavailableRecipientErrors.has(error.code),
          (error) => Effect.succeed({ error: error.code }),
        ),
      );
    const attempt: ForgeWorkflowAttempt = {
      stepId: step.id,
      attempt: attemptNumber,
      member,
      assignmentId: "error" in accepted ? null : accepted.assignmentId,
      threadId: "error" in accepted ? null : accepted.threadId,
      status: "error" in accepted ? "blocked" : "running",
      resultSummary: null,
      error: "error" in accepted ? accepted.error : null,
    };
    return {
      ...run,
      currentStepId: step.id,
      status: attempt.status === "blocked" ? "blocked" : "running",
      attempts: [...run.attempts, attempt],
    } satisfies ForgeWorkflowRun;
  });

  const start = (input: ForgeStartWorkflowInput) =>
    mutate(
      input,
      JSON.stringify([
        "start",
        input.id,
        input.expectedRevision,
        input.brief,
        input.expectedRecipients.map((member) => [member.memberId, member.expectedMemberRevision]),
      ]),
      Effect.gen(function* () {
        const workflowSnapshot = yield* workflows.preview(input);
        const { workflow, recipients } = workflowSnapshot;
        if (
          recipients.length !== input.expectedRecipients.length ||
          recipients.some(
            (member, index) => member.id !== input.expectedRecipients[index]?.memberId,
          )
        ) {
          return yield* new ForgeWorkflowError({
            code: "workflow_recipients_changed",
            currentWorkflow: workflow,
          });
        }
        for (const [index, member] of recipients.entries()) {
          if (input.expectedRecipients[index]?.expectedMemberRevision !== member.revision) {
            return yield* new ForgeTeamError({ code: "revision_conflict", currentMember: member });
          }
        }
        const id = ForgeWorkflowRunId.make(yield* random.uuidV4());
        const now = DateTime.formatIso(yield* DateTime.now);
        const run = yield* scheduleAttempt(
          {
            id,
            projectId: input.projectId,
            workflowSnapshot,
            requestId: input.requestId,
            brief: input.brief,
            status: "running",
            currentStepId: workflow.steps[0]!.id,
            revision: 1,
            attempts: [],
            createdAt: now,
            updatedAt: now,
          },
          0,
        );
        return { run };
      }),
    );

  const advance = (input: ForgeAdvanceWorkflowInput) =>
    mutate(
      input,
      JSON.stringify([
        input.action,
        input.runId,
        input.expectedRevision,
        input.replacement === undefined
          ? null
          : [input.replacement.memberId, input.replacement.expectedMemberRevision],
      ]),
      Effect.gen(function* () {
        const current = yield* find(input.projectId, input.runId);
        if (current === undefined) return yield* new ForgeWorkflowError({ code: "run_not_found" });
        if (current.revision !== input.expectedRevision) {
          return yield* new ForgeWorkflowError({
            code: "run_revision_conflict",
            currentRun: current,
          });
        }
        const invalidAction = () =>
          new ForgeWorkflowError({ code: "invalid_run_action", currentRun: current });
        const run = {
          ...current,
          revision: current.revision + 1,
          updatedAt: DateTime.formatIso(yield* DateTime.now),
        };
        const stepIndex = run.workflowSnapshot.workflow.steps.findIndex(
          ({ id }) => id === run.currentStepId,
        );
        if (input.action === "approve" && run.status === "awaiting_approval") {
          return { run: yield* scheduleAttempt(run, stepIndex + 1, input.replacement) };
        }
        if (input.action === "retry" && (run.status === "failed" || run.status === "blocked")) {
          return { run: yield* scheduleAttempt(run, stepIndex, input.replacement) };
        }
        if (input.action !== "stop" || run.status === "completed" || run.status === "stopped") {
          return yield* invalidAction();
        }
        const active = run.attempts.at(-1);
        if (
          run.status !== "running" ||
          active?.status !== "running" ||
          active.assignmentId === null
        ) {
          return { run: { ...run, status: "stopped" as const } };
        }
        yield* assignments.cancelPending(run.projectId, active.assignmentId);
        return {
          run: {
            ...run,
            status: "stopped" as const,
            attempts: [...run.attempts.slice(0, -1), { ...active, status: "stopped" as const }],
          },
          stopThreadId: active.threadId,
        };
      }),
    );

  const readOutcome = Effect.fn("forge.workflow.readOutcome")(function* (
    run: ForgeWorkflowRun,
    attempt: ForgeWorkflowAttempt,
  ) {
    if (attempt.assignmentId === null || attempt.threadId === null)
      return yield* persistenceError();
    const input = { projectId: run.projectId, threadId: attempt.threadId };
    const launchStatus = yield* assignments.launchStatus(run.projectId, attempt.assignmentId);
    if (launchStatus === "queued") return undefined;
    if (launchStatus !== "launched") return { error: "launch_failed" };
    const shell = yield* threads.getThreadShell(input.threadId);
    if (shell === null || shell.projectId !== input.projectId || shell.deletedAt != null) {
      return { error: "thread_unavailable" };
    }
    const records = yield* threads.getProjectThreadRecords(input, ["runs"]);
    const initial = records.runs.find((candidate) => candidate.ordinal === 1);
    if (initial === undefined || !ThreadManagement.isTerminalRunStatus(initial.status))
      return undefined;
    const outcome = yield* threads.waitForThread({
      ...input,
      runId: initial.id,
      timeoutMs: 1,
    });
    const finalized = outcome.run;
    if (outcome.timedOut || finalized == null) return undefined;

    const output = yield* threads.getProjectThreadRecords(input, ["turnItems", "messages"], {
      messageRoles: ["assistant"],
      messageRunIds: [finalized.id],
      turnItemRunIds: [finalized.id],
      turnItemTypes: ["assistant_message", "error"],
    });
    const items = output.turnItems.toSorted((a, b) => b.ordinal - a.ordinal);
    if (finalized.status !== "completed") {
      const failure = items.find((item) => item.type === "error");
      return { error: failure?.failure.message.slice(0, resultLimit) ?? finalized.status };
    }

    const assistantItems = items.filter((item) => item.type === "assistant_message");
    const assistantMessages = output.messages.filter((candidate) => !candidate.streaming);
    const textForItem = (item: AssistantTurnItem) =>
      assistantMessages.find((candidate) => candidate.id === item.messageId)?.text.trim() ||
      item.text.trim();

    const finalItems = assistantItems.filter((item) => !item.streaming);
    const text = (
      finalItems
        .filter((item) => item.phase === "final_answer")
        .map(textForItem)
        .find(Boolean) ??
      finalItems
        .filter((item) => item.phase === undefined)
        .map(textForItem)
        .find(Boolean) ??
      assistantMessages
        .filter((candidate) => !assistantItems.some((item) => item.messageId === candidate.id))
        .toSorted(
          (a, b) => DateTime.toEpochMillis(b.updatedAt) - DateTime.toEpochMillis(a.updatedAt),
        )
        .map((message) => message.text.trim())
        .find(Boolean)
    )?.slice(0, resultLimit);
    return text ? { resultSummary: text } : { error: "no_final_output" };
  });

  const reconcile = Effect.fn("forge.workflow.reconcile")(function* (run: ForgeWorkflowRun) {
    const active = run.attempts.at(-1);
    if (active?.status !== "running") return;
    const outcome = yield* readOutcome(run, active);
    if (outcome === undefined) return;
    yield* sql.withTransaction(
      Effect.gen(function* () {
        // The thread is read outside the write transaction. A stop or a newer attempt wins the race.
        const current = yield* find(run.projectId, run.id);
        if (current?.revision !== run.revision || current.status !== "running") return;
        const steps = run.workflowSnapshot.workflow.steps;
        const stepIndex = steps.findIndex(({ id }) => id === run.currentStepId);
        const failed = outcome.error !== undefined;
        const next = {
          ...run,
          revision: run.revision + 1,
          updatedAt: DateTime.formatIso(yield* DateTime.now),
          attempts: [
            ...run.attempts.slice(0, -1),
            {
              ...active,
              status: failed ? ("failed" as const) : ("succeeded" as const),
              resultSummary: outcome.resultSummary ?? null,
              error: outcome.error ?? null,
            },
          ],
        };
        if (failed) {
          yield* save({ ...next, status: "failed" }, null);
        } else if (stepIndex === steps.length - 1) {
          yield* save({ ...next, status: "completed" }, null);
        } else if (steps[stepIndex]?.transition === "manual") {
          yield* save({ ...next, status: "awaiting_approval" }, null);
        } else {
          yield* save(yield* scheduleAttempt(next, stepIndex + 1), null);
        }
      }),
    );
  });

  const stopThread = Effect.fn("forge.workflow.stopThread")(function* (
    run: ForgeWorkflowRun,
    threadId: ThreadId,
    stopAttempt: number,
  ) {
    const thread = yield* threads.getThreadShell(threadId);
    if (thread !== null && thread.projectId === run.projectId && thread.deletedAt == null) {
      const retry = yield* threads
        .dispatch({
          type: "thread.stop",
          commandId: CommandId.make(`forge-workflow-stop:${run.id}:${stopAttempt}`),
          threadId,
        })
        .pipe(
          Effect.as(false),
          // An ambiguous failure reuses the command ID. Only a durable rejection releases it.
          Effect.catchTags({
            OrchestratorCommandPreviouslyRejectedError: () =>
              sql`
                UPDATE forge_workflow_runs SET pending_stop_attempt = pending_stop_attempt + 1
                WHERE project_id = ${run.projectId} AND run_id = ${run.id}
                  AND pending_stop_thread_id = ${threadId} AND pending_stop_attempt = ${stopAttempt}
              `.pipe(Effect.as(true), Effect.mapError(persistenceError)),
          }),
        );
      if (retry) return;
    }
    // The same worker launches assignments and drains stop requests. An absent thread
    // has not been created, and cancelPending has already removed it from the queue.
    yield* sql`
      UPDATE forge_workflow_runs SET pending_stop_thread_id = NULL
      WHERE project_id = ${run.projectId} AND run_id = ${run.id}
        AND pending_stop_thread_id = ${threadId} AND pending_stop_attempt = ${stopAttempt}
    `.pipe(Effect.mapError(persistenceError));
  });

  const tick = Effect.gen(function* () {
    const pending = yield* sql`
      SELECT state_json AS run, pending_stop_thread_id AS "stopThreadId",
        pending_stop_attempt AS "stopAttempt"
      FROM forge_workflow_runs
      WHERE status = 'running' OR pending_stop_thread_id IS NOT NULL
      ORDER BY updated_at, run_id
    `.pipe(Effect.flatMap(decodePendingRuns), Effect.mapError(persistenceError));
    yield* Effect.forEach(
      pending,
      ({ run, stopThreadId, stopAttempt }) =>
        Effect.suspend(() =>
          stopThreadId === null ? reconcile(run) : stopThread(run, stopThreadId, stopAttempt),
        ).pipe(
          Effect.catch((error) =>
            Effect.logWarning("Unable to advance Forge workflow run", {
              projectId: run.projectId,
              runId: run.id,
              error,
            }),
          ),
        ),
      { discard: true },
    );
  });

  return { list, start, advance, tick };
});
