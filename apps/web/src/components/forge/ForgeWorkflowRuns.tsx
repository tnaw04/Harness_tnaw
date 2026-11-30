import {
  type ForgeAdvanceWorkflowInput,
  type ForgeMember,
  type ForgeWorkflowRun,
  type ThreadId,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useRef, useState } from "react";

import { randomUUID } from "../../lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";

interface ForgeWorkflowRunsProps {
  readonly runs: readonly ForgeWorkflowRun[];
  readonly availableMembers: readonly Pick<ForgeMember, "id" | "name" | "revision">[];
  readonly canOperate: boolean;
  readonly onAdvance: (input: ForgeAdvanceWorkflowInput) => Promise<ForgeWorkflowRun>;
  readonly onOpenThread: (threadId: ThreadId) => void;
  readonly canOpenThread?: (threadId: ThreadId) => boolean;
}

function useRunStatus(status: ForgeWorkflowRun["status"]) {
  const gt = useGT();
  switch (status) {
    case "running":
      return gt("Running");
    case "awaiting_approval":
      return gt("Waiting for approval");
    case "blocked":
      return gt("Workflow blocked");
    case "failed":
      return gt("Failed");
    case "completed":
      return gt("Completed");
    case "stopped":
      return gt("Stopped");
  }
}

function ForgeWorkflowRunCard({
  run,
  availableMembers,
  canOperate,
  onAdvance,
  onOpenThread,
  canOpenThread,
}: Omit<ForgeWorkflowRunsProps, "runs"> & { readonly run: ForgeWorkflowRun }) {
  const label = useRunStatus(run.status);
  const gt = useGT();
  const [replacementId, setReplacementId] = useState("");
  const [pendingRevision, setPendingRevision] = useState<number | null>(null);
  const [failedRevision, setFailedRevision] = useState<number | null>(null);
  const locked = useRef<{ readonly revision: number } | null>(null);
  const busy = pendingRevision === run.revision;
  const requests = useRef(new Map<string, string>());
  const canApprove = run.status === "awaiting_approval";
  const canRetry = run.status === "failed" || run.status === "blocked";
  const canStop = run.status !== "completed" && run.status !== "stopped";

  function attemptError(error: string) {
    switch (error) {
      case "member_not_found":
      case "member_archived":
      case "revision_conflict":
      case "model_unavailable":
        return gt("A selected bot or model is unavailable.");
      case "project_not_found":
      case "thread_unavailable":
        return gt("Session unavailable");
      case "launch_failed":
        return gt("Could not launch the step.");
      case "no_final_output":
        return gt("The step finished without a result.");
      case "failed":
        return gt("Failed");
      case "cancelled":
      case "rolled_back":
        return gt("Stopped");
      case "interrupted":
        return gt("Interrupted");
      default:
        return error;
    }
  }

  async function advance(action: ForgeAdvanceWorkflowInput["action"]) {
    if (!canOperate || locked.current?.revision === run.revision) return;
    const member =
      action === "stop" ? undefined : availableMembers.find(({ id }) => id === replacementId);
    const replacement =
      member === undefined
        ? undefined
        : {
            memberId: member.id,
            expectedMemberRevision: member.revision,
          };
    const key = JSON.stringify([run.revision, action, replacement]);
    const requestId = requests.current.get(key) ?? randomUUID();
    requests.current.set(key, requestId);
    const operation = { revision: run.revision };
    locked.current = operation;
    setPendingRevision(run.revision);
    setFailedRevision(null);
    try {
      await onAdvance({
        projectId: run.projectId,
        runId: run.id,
        expectedRevision: run.revision,
        requestId,
        ...(action === "stop"
          ? { action }
          : {
              action,
              ...(replacement === undefined ? {} : { replacement }),
            }),
      });
      if (locked.current === operation) setReplacementId("");
    } catch {
      if (locked.current === operation) setFailedRevision(run.revision);
    } finally {
      if (locked.current === operation) {
        locked.current = null;
        setPendingRevision(null);
      }
    }
  }

  return (
    <article className="space-y-2 rounded-md border border-border p-3">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">{run.workflowSnapshot.workflow.name}</h3>
        <Badge
          size="sm"
          variant={run.status === "failed" || run.status === "blocked" ? "error" : "secondary"}
        >
          {label}
        </Badge>
      </header>
      <ol className="list-decimal space-y-1 ps-5 text-sm">
        {run.workflowSnapshot.workflow.steps.map((step) => {
          const attempts = run.attempts.filter((attempt) => attempt.stepId === step.id);
          return (
            <li key={step.id} aria-current={step.id === run.currentStepId ? "step" : undefined}>
              <span className={step.id === run.currentStepId ? "font-semibold" : undefined}>
                {step.name}
              </span>
              {attempts.map((attempt) => {
                const threadId = attempt.threadId;
                return (
                  <div
                    key={attempt.attempt}
                    className="mt-1 flex flex-wrap items-center gap-x-2 text-muted-foreground"
                  >
                    <span>{attempt.member.name}</span>
                    {attempts.length > 1
                      ? gt("Attempt {number}", { number: attempt.attempt })
                      : null}
                    {threadId !== null &&
                    (attempt.status === "succeeded" || (canOpenThread?.(threadId) ?? true)) ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => onOpenThread(threadId)}
                      >
                        <T>Open session</T>
                      </Button>
                    ) : null}
                    {attempt.error || attempt.resultSummary ? (
                      <p className="w-full whitespace-pre-wrap break-words text-xs">
                        {attempt.error === null
                          ? attempt.resultSummary
                          : attemptError(attempt.error)}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </li>
          );
        })}
      </ol>
      {failedRevision === run.revision ? (
        <p role="alert" className="text-sm text-destructive-foreground">
          <T>Could not update this run. Check its current status or retry the same action.</T>
        </p>
      ) : null}
      {canOperate && canStop ? (
        <div className="flex flex-wrap items-end justify-end gap-2">
          {canApprove || canRetry ? (
            <label className="space-y-1 text-xs">
              <span>
                <T>Replacement bot</T>
              </span>
              <select
                className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm"
                value={replacementId}
                disabled={busy}
                onChange={(event) => setReplacementId(event.currentTarget.value)}
              >
                <option value="">
                  <T>Keep the configured bot</T>
                </option>
                {availableMembers.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {canApprove ? (
            <Button type="button" size="sm" disabled={busy} onClick={() => void advance("approve")}>
              <T>Approve and continue</T>
            </Button>
          ) : null}
          {canRetry ? (
            <Button type="button" size="sm" disabled={busy} onClick={() => void advance("retry")}>
              <T>Retry step</T>
            </Button>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="destructive-outline"
            disabled={busy}
            onClick={() => void advance("stop")}
          >
            <T>Stop workflow</T>
          </Button>
        </div>
      ) : null}
    </article>
  );
}

export function ForgeWorkflowRuns({ runs, ...props }: ForgeWorkflowRunsProps) {
  if (runs.length === 0) return null;
  return (
    <section className="mt-4 space-y-2">
      <h2 className="text-sm font-semibold">
        <T>Workflow runs</T>
      </h2>
      {runs.map((run) => (
        <ForgeWorkflowRunCard key={run.id} run={run} {...props} />
      ))}
    </section>
  );
}
