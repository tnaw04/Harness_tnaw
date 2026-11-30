import {
  ForgeAssignmentId,
  ForgeMemberId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type ForgeAssignInput,
  type ForgeMember,
} from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { ForgeAssignDialog } from "./ForgeAssignDialog";

const member: ForgeMember = {
  id: ForgeMemberId.make("review-bot"),
  projectId: ProjectId.make("forge-project"),
  name: "Bot xem diff",
  roleLabel: "Reviewer",
  instructions: "Đọc diff và nêu rủi ro.",
  spriteId: "copper",
  modelSelection: { instanceId: ProviderInstanceId.make("claude"), model: "claude-review" },
  revision: 4,
  archivedAt: null,
};

it("previews the chosen bot and reuses its request ID after a transport failure", async () => {
  const receipt = {
    assignmentId: ForgeAssignmentId.make("assignment-one"),
    threadId: ThreadId.make("thread-one"),
  };
  const assign = vi
    .fn<(input: ForgeAssignInput) => Promise<typeof receipt>>()
    .mockRejectedValueOnce(new Error("Connection lost"))
    .mockResolvedValueOnce(receipt);
  const accepted = vi.fn();
  await using _screen = await render(
    <ForgeAssignDialog
      member={member}
      providerLabel="Claude"
      modelLabel="Claude Review"
      workspaceRoot="/tmp/forge-project"
      enabled
      onClose={() => undefined}
      onAssign={assign}
      onAccepted={accepted}
    />,
  );
  const dialog = page.getByRole("dialog");
  await expect.element(dialog.getByText("Bot xem diff")).toBeVisible();
  await expect.element(dialog.getByText(/Claude Review/u)).toBeVisible();
  const brief = dialog.getByRole("textbox", { name: "Task brief" });
  await userEvent.fill(brief, "Kiểm tra phần thay đổi");
  const submit = dialog.getByRole("button", { name: "Send task" });
  await userEvent.click(submit);
  await expect.element(dialog.getByRole("alert")).toBeVisible();
  await expect.element(brief).toHaveValue("Kiểm tra phần thay đổi");
  await userEvent.click(submit);
  await vi.waitFor(() => expect(accepted).toHaveBeenCalledWith(receipt));
  expect(assign.mock.calls[0]).toEqual(assign.mock.calls[1]);
  expect(assign.mock.calls[0]?.[0]).toMatchObject({
    projectId: member.projectId,
    memberId: member.id,
    expectedMemberRevision: member.revision,
    brief: "Kiểm tra phần thay đổi",
  });
});
