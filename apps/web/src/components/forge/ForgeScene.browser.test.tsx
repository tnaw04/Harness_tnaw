import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ForgePage } from "./ForgePage";
import { ForgeScene } from "./ForgeScene";
import {
  MAX_VISIBLE_FORGE_STATIONS,
  createForgeDemoFixtures,
  type ForgeSceneMember,
} from "./forgeSceneState";

function makeTeamOfSize(count: number): ForgeSceneMember[] {
  const sprites = ["iron", "copper", "crystal"] as const;
  return Array.from({ length: count }, (_, index) => ({
    id: `member-${index + 1}`,
    name: `Bot Lò Rèn ${index + 1}`,
    roleLabel: index % 2 === 0 ? "Triển khai" : "Kiểm thử",
    instructions: "Giữ diff gọn",
    spriteId: sprites[index % sprites.length]!,
    providerLabel: index % 3 === 0 ? "Codex" : index % 3 === 1 ? "Claude" : "AGY",
    modelLabel: "default",
    status: index === 0 ? "running" : "idle",
    sessions: [],
    activeSessionCount: index === 0 ? 1 : 0,
  }));
}

describe("ForgeScene and ForgePage", () => {
  it("renders three distinct pixel sprites with accessible labels and supports keyboard selection", async () => {
    const fixtures = createForgeDemoFixtures();
    const onSelectMember = vi.fn();
    await using screen = await render(
      <ForgeScene
        members={fixtures.members}
        selectedMemberId={fixtures.members[0]!.id}
        reducedMotion={false}
        handoffs={fixtures.handoffs}
        onSelectMember={onSelectMember}
      />,
      { router: "/forge" },
    );

    const ironSprite = screen.container.querySelector('[data-sprite-id="iron"]');
    const copperSprite = screen.container.querySelector('[data-sprite-id="copper"]');
    const crystalSprite = screen.container.querySelector('[data-sprite-id="crystal"]');
    expect(ironSprite).not.toBeNull();
    expect(copperSprite).not.toBeNull();
    expect(crystalSprite).not.toBeNull();

    const firstBot = screen.getByRole("button", { name: /Codex sắt/i });
    const secondBot = screen.getByRole("button", { name: /Claude đồng/i });
    await expect.element(firstBot).toHaveAttribute("aria-pressed", "true");

    (secondBot.element() as HTMLElement).focus();
    await expect.element(secondBot).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onSelectMember).toHaveBeenCalledWith(fixtures.members[1]!.id, expect.anything());
  });

  it("keeps room and team list synchronized on the same selected member", async () => {
    await page.viewport(1280, 800);
    const fixtures = createForgeDemoFixtures();
    await using screen = await render(
      <ForgePage
        projectName="Harness_tnaw"
        members={fixtures.members}
        handoffs={fixtures.handoffs}
      />,
      { router: "/forge" },
    );

    const claudeRoomButton = screen.getByRole("button", { name: /^Claude đồng/i });
    await userEvent.click(claudeRoomButton);
    await expect.element(claudeRoomButton).toHaveAttribute("aria-pressed", "true");

    const listToggle = screen.getByRole("button", { name: /Team list|Danh sách đội/i }).first();
    await userEvent.click(listToggle);

    const agyRow = screen.getByRole("button", { name: /^AGY pha lê/i });
    await userEvent.click(agyRow);
    await expect.element(agyRow).toHaveAttribute("aria-pressed", "true");

    const roomToggle = screen.getByRole("button", { name: /Workshop|Phòng/i }).first();
    await userEvent.click(roomToggle);
    await expect
      .element(screen.getByRole("button", { name: /^AGY pha lê/i }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("uses static sprite frames and static handoff cue when reducedMotion is enabled", async () => {
    const fixtures = createForgeDemoFixtures();
    const runningMembers = fixtures.members.map((member) => ({
      ...member,
      status: "running" as const,
    }));
    const liveHandoffs = fixtures.handoffs.map((handoff) => ({ ...handoff, live: true }));

    await using screen = await render(
      <ForgeScene
        members={runningMembers}
        selectedMemberId={runningMembers[0]!.id}
        reducedMotion={true}
        handoffs={liveHandoffs}
        onSelectMember={() => undefined}
      />,
      { router: "/forge" },
    );

    const sceneRoot = screen.container.querySelector('[data-slot="forge-scene"]');
    expect(sceneRoot?.getAttribute("data-motion-mode")).toBe("reduced");
    const spriteFrames = Array.from(
      screen.container.querySelectorAll<HTMLElement>("[data-sprite-frame]"),
    ).map((element) => element.dataset.spriteFrame);
    expect(spriteFrames).toEqual(["0", "0", "0"]);
    expect(screen.container.querySelector('[data-handoff-mode="static"]')).not.toBeNull();
  });

  it("groups members past station capacity into an overflow cluster that opens the full list", async () => {
    await page.viewport(1280, 800);
    const members = makeTeamOfSize(MAX_VISIBLE_FORGE_STATIONS + 4);
    await using screen = await render(
      <ForgePage projectName="Harness_tnaw" members={members} handoffs={[]} />,
      { router: "/forge" },
    );

    const overflowButton = screen.getByRole("button", { name: /\+4/i });
    await expect.element(overflowButton).toBeVisible();
    await userEvent.click(overflowButton);

    const tenthBot = screen.getByRole("button", { name: /^Bot Lò Rèn 10/i });
    await expect.element(tenthBot).toBeVisible();
    await userEvent.click(tenthBot);
    await expect.element(tenthBot).toHaveAttribute("aria-pressed", "true");
  });

  it("opens details in a narrow drawer, closes with Escape, and restores focus to the opener", async () => {
    await page.viewport(800, 600);
    const fixtures = createForgeDemoFixtures();
    await using screen = await render(
      <ForgePage
        projectName="Harness_tnaw"
        members={fixtures.members}
        handoffs={fixtures.handoffs}
      />,
      { router: "/forge" },
    );

    const agyButton = screen.getByRole("button", { name: /^AGY pha lê/i });
    await userEvent.click(agyButton);

    const drawer = page.getByRole("dialog");
    await expect.element(drawer).toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    await expect.element(agyButton).toHaveFocus();
  });

  it("shows empty project/team states and disables write controls when disconnected", async () => {
    await page.viewport(1280, 800);
    const onOpenProject = vi.fn();
    await using screen = await render(
      <ForgePage projectName={null} members={[]} handoffs={[]} onOpenProject={onOpenProject} />,
      { router: "/forge" },
    );

    const openProjectBtn = screen.getByRole("button", { name: /Open project|Mở dự án/i });
    await userEvent.click(openProjectBtn);
    expect(onOpenProject).toHaveBeenCalledTimes(1);

    const fixtures = createForgeDemoFixtures();
    await screen.rerender(
      <ForgePage
        projectName="Harness_tnaw"
        members={fixtures.members}
        handoffs={fixtures.handoffs}
        syncState="disconnected"
        onAssignMember={() => undefined}
      />,
    );

    const assignBtn = screen.getByRole("button", { name: /Assign task|Giao việc/i });
    await expect.element(assignBtn).toBeDisabled();
  });

  it("opens and stops a waiting session, then retries that assignment after it fails", async () => {
    await page.viewport(1280, 800);
    const member = createForgeDemoFixtures().members[0]!;
    const session = {
      id: "waiting-assignment",
      threadId: "waiting-thread",
      title: "Kiểm tra",
      goal: "Review the diff",
      status: "awaiting_approval" as const,
      threadAvailable: true,
      updatedAt: "2026-11-30T10:00:00Z",
    };
    const onOpenThread = vi.fn();
    const onStopSession = vi.fn();
    const onRetrySession = vi.fn();
    const callbacks = { onOpenThread, onStopSession, onRetrySession };
    await using screen = await render(
      <ForgePage
        projectName="Test"
        members={[{ ...member, sessions: [session] }]}
        handoffs={[]}
        {...callbacks}
      />,
      { router: "/forge" },
    );
    await expect.element(screen.getByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Review request" }));
    expect(onOpenThread).toHaveBeenCalledWith(session.threadId, "approval");
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStopSession).toHaveBeenCalledWith(expect.objectContaining({ id: member.id }), session);

    const failed = { ...session, status: "error" as const };
    await screen.rerender(
      <ForgePage
        projectName="Test"
        members={[{ ...member, sessions: [failed] }]}
        handoffs={[]}
        {...callbacks}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetrySession).toHaveBeenCalledWith(expect.objectContaining({ id: member.id }), failed);
  });

  it("opens and stops sessions from an archived bot in the team list", async () => {
    await page.viewport(1280, 800);
    const [member, active] = createForgeDemoFixtures().members;
    const current = member!.sessions[0]!;
    const past = {
      ...current,
      id: "past-assignment",
      threadId: "past-thread",
      title: "Previous review",
      status: "completed" as const,
    };
    const archived = {
      ...member!,
      archivedAt: "2026-11-30T10:00:00Z",
      sessions: [current, past],
    };
    const onOpenThread = vi.fn();
    const onStopSession = vi.fn();
    await using screen = await render(
      <ForgePage
        projectName="Test"
        members={[active!, archived]}
        handoffs={[]}
        onAssignMember={() => undefined}
        onOpenThread={onOpenThread}
        onStopSession={onStopSession}
      />,
      { router: "/forge" },
    );
    const archivedBot = screen.getByRole("button", { name: /^Codex sắt/u });
    await expect.element(archivedBot).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Team list" }).first());
    await userEvent.click(archivedBot);
    await expect
      .element(screen.getByRole("button", { name: "Assign task" }))
      .not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStopSession).toHaveBeenCalledWith(archived, current);
    await userEvent.click(screen.getByRole("button", { name: past.title }));
    await userEvent.click(screen.getByRole("button", { name: "Open session" }));
    expect(onOpenThread).toHaveBeenCalledWith(past.threadId, "chat");
  });

  it("focuses the accepted session under its new recipient", async () => {
    await page.viewport(1280, 800);
    const members = createForgeDemoFixtures().members;
    const target = members[1]!;
    const session = target.sessions[0]!;
    const onOpenThread = vi.fn();
    const props = { projectName: "Test", members, handoffs: [], onOpenThread };
    await using view = await render(<ForgePage {...props} />, { router: "/forge" });
    await view.rerender(
      <ForgePage {...props} focusSession={{ memberId: target.id, sessionId: session.id }} />,
    );
    await userEvent.click(view.getByRole("button", { name: "Open session" }));
    expect(onOpenThread).toHaveBeenCalledWith(session.threadId, "chat");
  });
});
