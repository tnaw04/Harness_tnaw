import {
  ForgeMemberId,
  ForgeWorkflowId,
  ForgeWorkflowStepId,
  ProjectId,
  ProviderInstanceId,
  type ForgePreviewWorkflowInput,
  type ForgeSaveWorkflowInput,
  type ForgeWorkflow,
  type ForgeWorkflowPreview,
} from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { ForgeWorkflowPanel } from "./ForgeWorkflowPanel";

it("saves reordered steps with the selected approval policy", async () => {
  const projectId = ProjectId.make("workflow-room");
  const authorId = ForgeMemberId.make("author");
  const reviewerId = ForgeMemberId.make("reviewer");
  const workflow: ForgeWorkflow = {
    id: ForgeWorkflowId.make("small-change"),
    projectId,
    name: "Thay đổi nhỏ",
    revision: 1,
    updatedAt: "2026-11-30T00:00:00.000Z",
    steps: [
      {
        id: ForgeWorkflowStepId.make("author-step"),
        name: "Viết",
        memberId: authorId,
        instructions: "Tạo diff",
        transition: "automatic",
      },
      {
        id: ForgeWorkflowStepId.make("reviewer-step"),
        name: "Duyệt",
        memberId: reviewerId,
        instructions: "Xem diff",
        transition: "manual",
      },
    ],
  };
  const save = vi.fn(async (input: ForgeSaveWorkflowInput) => ({
    ...workflow,
    name: input.name,
    steps: input.steps,
    revision: 2,
  }));
  const preview = vi.fn(async (input: ForgePreviewWorkflowInput): Promise<ForgeWorkflowPreview> => {
    const saved: ForgeWorkflow = await save.mock.results[0]!.value;
    return {
      workflow: saved,
      recipients: saved.steps.map((step) => ({
        id: step.memberId,
        projectId: input.projectId,
        name: step.memberId === reviewerId ? "Bot duyệt" : "Bot viết",
        roleLabel: "Kiểm tra phiên bản hiện tại",
        instructions: "",
        spriteId: "iron",
        modelSelection: { instanceId: ProviderInstanceId.make("claude"), model: "current-model" },
        revision: 2,
        archivedAt: null,
      })),
    };
  });
  await using _screen = await render(
    <ForgeWorkflowPanel
      open
      projectId={projectId}
      workflows={[workflow]}
      availableMembers={[
        { id: authorId, name: "Bot viết" },
        { id: reviewerId, name: "Bot duyệt" },
      ]}
      canEdit
      onOpenChange={() => undefined}
      onSave={save}
      onPreview={preview}
    />,
  );
  const dialog = page.getByRole("dialog", { name: "Workflows" });
  await userEvent.click(dialog.getByRole("button", { name: workflow.name }));
  await userEvent.click(dialog.getByRole("button", { name: "Move step up" }).nth(1));
  await dialog.getByRole("combobox", { name: "Next step" }).first().selectOptions("automatic");
  await userEvent.click(dialog.getByRole("button", { name: "Save workflow" }));
  await vi.waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      projectId,
      id: workflow.id,
      expectedRevision: 1,
      name: workflow.name,
      steps: [{ ...workflow.steps[1], transition: "automatic" }, workflow.steps[0]],
    }),
  );
  await userEvent.click(dialog.getByRole("button", { name: "Preview workflow" }));
  await expect
    .element(
      dialog
        .getByRole("listitem")
        .first()
        .getByText("Bot duyệt · Kiểm tra phiên bản hiện tại · claude · current-model", {
          exact: true,
        }),
    )
    .toBeVisible();
  expect(preview).toHaveBeenCalledWith({ projectId, id: workflow.id, expectedRevision: 2 });
});
