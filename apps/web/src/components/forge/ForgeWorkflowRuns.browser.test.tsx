import {
  ForgeAssignmentId,
  ForgeMemberId,
  ForgeWorkflowId,
  ForgeWorkflowStepId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type ForgeAdvanceWorkflowInput,
  type ForgeWorkflowRun,
} from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { ForgeWorkflowRuns } from "./ForgeWorkflowRuns";

it("reuses the approval request and opens the saved step result", async () => {
  const at = "2026-11-30T00:00:00.000Z";
  const projectId = ProjectId.make("forge-workflow");
  const member = {
    id: ForgeMemberId.make("author"),
    projectId,
    name: "Bot viết",
    roleLabel: "Triển khai",
    spriteId: "iron" as const,
    instructions: "",
    modelSelection: { instanceId: ProviderInstanceId.make("claude"), model: "model" },
    revision: 1,
    archivedAt: null,
  };
  const step = {
    id: ForgeWorkflowStepId.make("first"),
    name: "Viết",
    memberId: member.id,
    instructions: "Tạo diff",
    transition: "manual" as const,
  };
  const threadId = ThreadId.make("saved-result");
  const run: ForgeWorkflowRun = {
    id: "handoff-run" as ForgeWorkflowRun["id"],
    requestId: "start-request",
    projectId,
    brief: "Tạo thay đổi",
    workflowSnapshot: {
      workflow: {
        id: ForgeWorkflowId.make("workflow"),
        projectId,
        name: "Luồng thử",
        updatedAt: at,
        revision: 1,
        steps: [step, { ...step, id: ForgeWorkflowStepId.make("second"), name: "Duyệt" }],
      },
      recipients: [member, member],
    },
    status: "awaiting_approval",
    currentStepId: step.id,
    revision: 3,
    createdAt: at,
    updatedAt: at,
    attempts: [
      {
        stepId: step.id,
        attempt: 1,
        member,
        assignmentId: ForgeAssignmentId.make("accepted"),
        threadId,
        status: "succeeded",
        resultSummary: "Bản thay đổi đã xong",
        error: null,
      },
    ],
  };
  const open = vi.fn();
  const advance = vi
    .fn<(input: ForgeAdvanceWorkflowInput) => Promise<ForgeWorkflowRun>>()
    .mockRejectedValueOnce(new Error("Connection lost"))
    .mockResolvedValueOnce({ ...run, status: "running", revision: 4 });
  await using _screen = await render(
    <ForgeWorkflowRuns
      runs={[run]}
      availableMembers={[member]}
      canOperate
      onAdvance={advance}
      onOpenThread={open}
    />,
  );
  await userEvent.click(page.getByRole("button", { name: "Open session" }));
  expect(open).toHaveBeenCalledWith(threadId);
  const approve = page.getByRole("button", { name: "Approve and continue" });
  await userEvent.click(approve);
  await expect.element(page.getByRole("alert")).toBeVisible();
  await userEvent.click(approve);
  await vi.waitFor(() => expect(advance).toHaveBeenCalledTimes(2));
  expect(advance.mock.calls[0]).toEqual(advance.mock.calls[1]);
  expect(advance.mock.calls[1]?.[0]).toMatchObject({
    projectId,
    runId: run.id,
    expectedRevision: 3,
    action: "approve",
  });
});
