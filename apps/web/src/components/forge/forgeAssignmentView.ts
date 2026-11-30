import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ForgeAssignment } from "@t3tools/contracts";

import type { ForgeMemberActivityStatus, ForgeMemberSessionItem } from "./forgeSceneState";

function sessionStatus(
  assignment: ForgeAssignment,
  thread: EnvironmentThreadShell | undefined,
): ForgeMemberActivityStatus {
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
    default:
      switch (assignment.launchStatus) {
        case "queued":
          return "starting";
        case "failed":
          return "error";
        case "launched":
          return "idle";
      }
  }
}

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
    status: sessionStatus(assignment, thread),
    updatedAt: thread?.updatedAt ?? assignment.createdAt,
    threadAvailable: thread !== undefined || assignment.launchStatus === "launched",
    errorMessage:
      thread?.source.lastError ?? (assignment.launchStatus === "failed" ? launchFailure : null),
    hasDiff: thread?.latestRun !== null && thread?.latestRun !== undefined,
    retryOf: assignment.retryOf,
  };
}
