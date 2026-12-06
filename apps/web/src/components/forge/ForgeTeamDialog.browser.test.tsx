import {
  ForgeMemberId,
  ProviderDriverKind,
  ForgeTeamError,
  ProjectId,
  ProviderInstanceId,
  type ForgeMember,
  type ForgeUpsertMemberInput,
  type ServerProvider,
} from "@t3tools/contracts";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
import { ForgeTeamDialog } from "./ForgeTeamDialog";

const projectId = ProjectId.make("forge-demo");
const instanceId = ProviderInstanceId.make("codex");
const provider = {
  instanceId,
  driver: ProviderDriverKind.make("codex"),
  enabled: true,
  installed: true,
  version: null,
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-11-30T00:00:00Z",
  models: [{ slug: "gpt-5.4", name: "GPT-5.4", capabilities: null, isCustom: false }],
  slashCommands: [],
  skills: [],
} satisfies ServerProvider;

const reviewer: ForgeMember = {
  id: ForgeMemberId.make("review-bot"),
  projectId,
  name: "Bot xem lại",
  roleLabel: "Review",
  instructions: "Chỉ đọc diff",
  spriteId: "copper",
  modelSelection: { instanceId, model: "gpt-5.4" },
  revision: 1,
  archivedAt: null,
};

describe("Temple team configuration", () => {
  it("saves another bot on the same CLI with a separate role and sprite", async () => {
    const save = vi.fn(async (input: ForgeUpsertMemberInput): Promise<ForgeMember> => ({
      ...input,
      id: ForgeMemberId.make("second-bot"),
      revision: 1,
      archivedAt: null,
    }));
    function Team() {
      const [members, setMembers] = useState([reviewer]);
      return (
        <ForgeTeamDialog
          open
          projectId={projectId}
          members={members}
          providers={[provider]}
          canEdit
          onOpenChange={() => undefined}
          onSave={async (input) => {
            const saved = await save(input);
            setMembers([...members, saved]);
            return saved;
          }}
          onArchive={async () => reviewer}
          onOpenProviders={() => undefined}
        />
      );
    }
    await using _screen = await render(<Team />);
    const dialog = page.getByRole("dialog");
    await expect.element(dialog.getByRole("heading", { name: "Temple team" })).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Add bot" }));
    await userEvent.fill(dialog.getByRole("textbox", { name: "Bot name" }), "Bot thử nghiệm");
    await userEvent.fill(dialog.getByRole("textbox", { name: "Role", exact: true }), "Test");
    await dialog.getByRole("combobox", { name: "Provider" }).selectOptions(instanceId);
    await dialog.getByRole("combobox", { name: "Model" }).selectOptions("gpt-5.4");
    const spriteSelect = dialog.getByRole("combobox", { name: "Sprite" });
    await expect
      .element(spriteSelect.getByRole("option", { name: "Destined One", exact: true }))
      .toHaveAttribute("value", "iron");
    await expect
      .element(spriteSelect.getByRole("option", { name: "Taoist Sage", exact: true }))
      .toHaveAttribute("value", "copper");
    await expect
      .element(spriteSelect.getByRole("option", { name: "Alchemist", exact: true }))
      .toHaveAttribute("value", "crystal");
    await spriteSelect.selectOptions("crystal");
    await userEvent.click(dialog.getByRole("button", { name: "Save bot" }));
    await expect.element(dialog.getByText("Bot thử nghiệm")).toBeVisible();
    await expect.element(dialog.getByText("Bot xem lại")).toBeVisible();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId,
        name: "Bot thử nghiệm",
        roleLabel: "Test",
        spriteId: "crystal",
        modelSelection: { instanceId, model: "gpt-5.4" },
      }),
    );
  });

  it("preserves a draft when another window edits the bot, then lets the user load the latest version", async () => {
    const newer = { ...reviewer, roleLabel: "New version", revision: 2 };
    await using _screen = await render(
      <ForgeTeamDialog
        open
        projectId={projectId}
        members={[reviewer]}
        providers={[provider]}
        canEdit
        onOpenChange={() => undefined}
        onSave={async () => {
          throw new ForgeTeamError({ code: "revision_conflict", currentMember: newer });
        }}
        onArchive={async () => reviewer}
        onOpenProviders={() => undefined}
      />,
    );
    const dialog = page.getByRole("dialog");
    await userEvent.click(dialog.getByRole("button", { name: "Edit Bot xem lại" }));
    const role = dialog.getByRole("textbox", { name: "Role", exact: true });
    await userEvent.fill(role, "Bản đang nhập");
    await userEvent.click(dialog.getByRole("button", { name: "Save bot" }));
    await expect.element(role).toHaveValue("Bản đang nhập");
    await userEvent.click(dialog.getByRole("button", { name: "Load latest version" }));
    await expect.element(role).toHaveValue("New version");
  });

  it("opens provider settings and lets the user archive a bot with an unavailable CLI", async () => {
    const openProviders = vi.fn();
    const archive = vi.fn(async () => ({
      ...reviewer,
      revision: 2,
      archivedAt: "2026-11-30T00:01:00Z",
    }));
    function Team() {
      const [members, setMembers] = useState([reviewer]);
      return (
        <ForgeTeamDialog
          open
          projectId={projectId}
          members={members}
          providers={[]}
          canEdit
          onOpenChange={() => undefined}
          onArchive={async (input) => {
            const archived = await archive();
            setMembers(members.map((member) => (member.id === input.id ? archived : member)));
            return archived;
          }}
          onSave={async () => reviewer}
          onOpenProviders={openProviders}
        />
      );
    }
    await using _screen = await render(<Team />);
    const dialog = page.getByRole("dialog");
    await userEvent.click(dialog.getByRole("button", { name: "Edit Bot xem lại" }));
    await userEvent.click(dialog.getByRole("button", { name: "Fix connection" }));
    expect(openProviders).toHaveBeenCalledWith(instanceId);
    await userEvent.click(dialog.getByRole("button", { name: "Archive bot" }));
    await expect.element(dialog.getByText("Bot xem lại")).not.toBeInTheDocument();
    expect(archive).toHaveBeenCalledOnce();
  });

  it("renders Roundtable Hold title, Elden archetype labels, and data-sanctuary-theme='elden' when elden theme is active", async () => {
    const previous = localStorage.getItem(SANCTUARY_THEME_STORAGE_KEY);
    localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, JSON.stringify("elden"));
    using _cleanup = {
      [Symbol.dispose]() {
        if (previous === null) localStorage.removeItem(SANCTUARY_THEME_STORAGE_KEY);
        else localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, previous);
      },
    };

    await using _screen = await render(
      <ForgeTeamDialog
        open
        projectId={projectId}
        members={[reviewer]}
        providers={[provider]}
        canEdit
        onOpenChange={() => undefined}
        onSave={async () => reviewer}
        onArchive={async () => reviewer}
        onOpenProviders={() => undefined}
      />,
    );

    const dialog = page.getByRole("dialog");
    await expect.element(dialog).toHaveAttribute("data-sanctuary-theme", "elden");
    await expect.element(dialog.getByRole("heading", { name: "Roundtable team" })).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Add bot" }));

    const spriteSelect = dialog.getByRole("combobox", { name: "Sprite" });
    await expect
      .element(spriteSelect.getByRole("option", { name: "Tarnished Knight", exact: true }))
      .toHaveAttribute("value", "iron");
    await expect
      .element(spriteSelect.getByRole("option", { name: "Glintstone Mage", exact: true }))
      .toHaveAttribute("value", "copper");
    await expect
      .element(spriteSelect.getByRole("option", { name: "Finger Maiden", exact: true }))
      .toHaveAttribute("value", "crystal");
  });
});
