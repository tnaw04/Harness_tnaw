import {
  ForgeAssignmentId,
  ForgeMemberId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  type ForgeAssignInput,
  type ForgeAssignmentReceipt,
  type ForgeMember,
} from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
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

const recipient = { member, providerLabel: "Claude", modelLabel: "Claude Review" };

it("accepts an exact persisted receipt even if the command promise does not settle", async () => {
  const result = Promise.withResolvers<ForgeAssignmentReceipt>();
  const assignment = {
    assignmentId: ForgeAssignmentId.make("durable-assignment"),
    threadId: ThreadId.make("durable-thread"),
  };
  const send = vi.fn((_input: ForgeAssignInput) => result.promise);
  const accepted = vi.fn();
  const props = {
    recipients: [recipient],
    initialMemberId: member.id,
    workspaceRoot: "/tmp/forge-project",
    initialBrief: "Xem diff",
    enabled: true,
    onClose: () => undefined,
    onAssign: send,
    onAccepted: accepted,
  };
  await using view = await render(<ForgeAssignDialog {...props} />);
  await userEvent.click(page.getByRole("button", { name: "Send task" }));
  const requestId = send.mock.calls[0]![0].requestId;
  await view.rerender(
    <ForgeAssignDialog
      {...props}
      assignments={[{ ...assignment, requestId: "another-request" }]}
    />,
  );
  expect(accepted).not.toHaveBeenCalled();
  await view.rerender(
    <ForgeAssignDialog {...props} assignments={[{ ...assignment, requestId }]} />,
  );
  await vi.waitFor(() => expect(accepted).toHaveBeenCalledExactlyOnceWith(assignment));
  result.resolve(assignment);
  await expect.element(page.getByRole("textbox", { name: "Task brief" })).toBeEnabled();
  expect(accepted).toHaveBeenCalledTimes(1);
});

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
      recipients={[recipient]}
      initialMemberId={member.id}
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

it("retries a prior assignment with another recipient and keeps one request ID per recipient and brief", async () => {
  const replacement: ForgeMember = {
    ...member,
    id: ForgeMemberId.make("implementation-bot"),
    name: "Bot triển khai",
    roleLabel: "Implementer",
    instructions: "Triển khai thay đổi đã duyệt.",
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
    revision: 6,
  };
  const previous = ForgeAssignmentId.make("failed-assignment");
  const assign = vi.fn(async (_input: ForgeAssignInput) => {
    throw new Error("Connection lost");
  });
  await using _screen = await render(
    <ForgeAssignDialog
      recipients={[
        recipient,
        { member: replacement, providerLabel: "Codex", modelLabel: "GPT-5.4" },
      ]}
      initialMemberId={member.id}
      workspaceRoot="/tmp/forge-project"
      initialBrief="Kiểm tra phần thay đổi"
      retryOf={previous}
      enabled
      onClose={() => undefined}
      onAssign={assign}
      onAccepted={() => undefined}
    />,
  );
  const dialog = page.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "Recipient" });
  const brief = dialog.getByRole("textbox", { name: "Task brief" });
  const send = dialog.getByRole("button", { name: "Send task" });
  const alert = dialog.getByRole("alert");
  await expect.element(picker).toHaveValue(member.id);
  await expect.element(brief).toHaveValue("Kiểm tra phần thay đổi");
  await userEvent.click(send);
  await expect.element(alert).toBeVisible();

  await picker.selectOptions(replacement.id);
  await expect.element(dialog.getByText(/Implementer · Codex · GPT-5.4/u)).toBeVisible();
  await expect.element(dialog.getByText("Triển khai thay đổi đã duyệt.")).toBeVisible();
  await userEvent.click(send);
  await expect.element(alert).toBeVisible();
  await userEvent.click(send);
  await expect.element(alert).toBeVisible();

  await userEvent.fill(brief, "Triển khai phần thay đổi");
  await userEvent.click(send);
  await expect.element(alert).toBeVisible();
  await picker.selectOptions(member.id);
  await userEvent.fill(brief, "Kiểm tra phần thay đổi");
  await userEvent.click(send);
  await expect.element(alert).toBeVisible();

  const [original, changedRecipient, repeated, changedBrief, returned] = assign.mock.calls.map(
    ([input]) => input,
  );
  expect(changedRecipient).toMatchObject({
    memberId: replacement.id,
    expectedMemberRevision: 6,
    brief: "Kiểm tra phần thay đổi",
    retryOf: previous,
  });
  expect(changedRecipient?.requestId).not.toBe(original?.requestId);
  expect(repeated).toEqual(changedRecipient);
  expect(changedBrief?.requestId).not.toBe(changedRecipient?.requestId);
  expect(returned).toEqual(original);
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
    <ForgeAssignDialog
      recipients={[recipient]}
      initialMemberId={member.id}
      workspaceRoot="/tmp/forge-project"
      enabled
      onClose={() => undefined}
      onAssign={vi.fn(async () => ({
        assignmentId: ForgeAssignmentId.make("elden-assignment"),
        threadId: ThreadId.make("elden-thread"),
      }))}
      onAccepted={() => undefined}
    />,
  );

  await expect.element(page.getByRole("dialog")).toHaveAttribute("data-sanctuary-theme", "elden");
});
