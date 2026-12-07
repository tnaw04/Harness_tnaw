import {
  ForgeMemberId,
  ForgeWorkflowId,
  ForgeWorkflowStepId,
  ProjectId,
  ProviderInstanceId,
  type ForgePreviewWorkflowInput,
  type ForgeSaveWorkflowInput,
  type ForgeStartWorkflowInput,
  type ForgeWorkflow,
  type ForgeWorkflowPreview,
} from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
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
  const start = vi.fn(async (_input: ForgeStartWorkflowInput) => {
    throw new Error("Connection lost");
  });
  await using _screen = await render(
    <ForgeWorkflowPanel
      open
      projectId={projectId}
      workflows={[workflow]}
      availableMembers={[
        { id: authorId, name: "Bot viết", revision: 1 },
        { id: reviewerId, name: "Bot duyệt", revision: 1 },
      ]}
      canEdit
      onOpenChange={() => undefined}
      onSave={save}
      onPreview={preview}
      onStart={start}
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
  await userEvent.fill(dialog.getByRole("textbox", { name: "Workflow task" }), "Kiểm tra bản sửa");
  const startButton = dialog.getByRole("button", { name: "Start workflow" });
  await userEvent.click(startButton);
  await expect.element(dialog.getByRole("alert")).toBeVisible();
  await userEvent.click(startButton);
  await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(2));
  expect(start.mock.calls[0]).toEqual(start.mock.calls[1]);
  expect(start.mock.calls[0]?.[0]).toMatchObject({
    projectId,
    id: workflow.id,
    expectedRevision: 2,
    expectedRecipients: [
      { memberId: reviewerId, expectedMemberRevision: 2 },
      { memberId: authorId, expectedMemberRevision: 2 },
    ],
    brief: "Kiểm tra bản sửa",
  });
});

it("applies data-sanctuary-theme='elden' when the Roundtable Hold theme is stored", async () => {
  const previous = localStorage.getItem(SANCTUARY_THEME_STORAGE_KEY);
  localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, JSON.stringify("elden"));
  using _cleanup = {
    [Symbol.dispose]() {
      if (previous === null) localStorage.removeItem(SANCTUARY_THEME_STORAGE_KEY);
      else localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, previous);
    },
  };

  await using _screen = await render(
    <ForgeWorkflowPanel
      open
      projectId={ProjectId.make("workflow-room")}
      workflows={[]}
      availableMembers={[]}
      canEdit
      onOpenChange={() => undefined}
      onSave={vi.fn(async () => {
        throw new Error("not used");
      })}
      onPreview={vi.fn(async () => {
        throw new Error("not used");
      })}
      onStart={vi.fn(async () => {
        throw new Error("not used");
      })}
    />,
  );

  await expect
    .element(page.getByRole("dialog", { name: "Workflows" }))
    .toHaveAttribute("data-sanctuary-theme", "elden");
});
