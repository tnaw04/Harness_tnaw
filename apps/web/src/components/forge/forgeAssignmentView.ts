import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ForgeAssignment, ForgeHandoff } from "@t3tools/contracts";

import type { ForgeMemberActivityStatus, ForgeMemberSessionItem } from "./forgeSceneState";

function threadStatus(
  thread: EnvironmentThreadShell | undefined,
): ForgeMemberActivityStatus | undefined {
  if (thread?.hasPendingApprovals) return "awaiting_approval";
  if (thread?.hasPendingUserInput) return "awaiting_input";
  if (thread?.blockedOnThreadWait) return "waiting_subtask";
  switch (thread?.source.activityRunStatus ?? thread?.source.status) {
    case "queued":
    case "preparing":
    case "starting":
      return "starting";
    case "running":
    case "waiting":
      return "running";
    case "completed":
      return "completed";
    case "failed":
      return "error";
    case "interrupted":
      return "interrupted";
    case "cancelled":
    case "rolled_back":
      return "stopped";
  }
}

const assignmentStatus = {
  queued: "starting",
  failed: "error",
  launched: "idle",
} as const;

export function toForgeAssignmentSession(
  assignment: ForgeAssignment,
  thread: EnvironmentThreadShell | undefined,
  launchFailure: string,
): ForgeMemberSessionItem {
  return {
    id: assignment.assignmentId,
    threadId: assignment.threadId,
    title: thread?.title ?? assignment.brief.split(/\r?\n/, 1)[0]!.slice(0, 100),
    goal: assignment.brief,
    status: assignment.cancelled
      ? "stopped"
      : (threadStatus(thread) ?? assignmentStatus[assignment.launchStatus]),
    updatedAt: thread?.updatedAt ?? assignment.createdAt,
    threadAvailable: thread !== undefined || assignment.launchStatus === "launched",
    errorMessage:
      thread?.source.lastError ??
      (assignment.launchStatus === "failed" && !assignment.cancelled ? launchFailure : null),
    hasDiff: thread?.latestRun !== null && thread?.latestRun !== undefined,
    retryOf: assignment.retryOf,
  };
}

export function toForgeHandoffSession(
  handoff: ForgeHandoff,
  thread: EnvironmentThreadShell | undefined,
): ForgeMemberSessionItem {
  return {
    id: handoff.id,
    threadId: handoff.targetThreadId,
    title: thread?.title ?? handoff.goalSummary,
    goal: handoff.goalSummary,
    status: threadStatus(thread) ?? (handoff.status === "active" ? "starting" : handoff.status),
    updatedAt: thread?.updatedAt ?? handoff.updatedAt,
    threadAvailable: true,
    errorMessage: thread?.source.lastError ?? null,
    hasDiff: thread?.latestRun !== null && thread?.latestRun !== undefined,
    retryable: false,
  };
}
