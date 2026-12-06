import appCss from "~/index.css?inline";

import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { SANCTUARY_THEME_STORAGE_KEY } from "../../hooks/useSanctuaryTheme";
import { ROUNDTABLE_MAP_CONFIG } from "./assets/pixelAssets";
import { ForgePage } from "./ForgePage";
import { ForgePixelSprite, ForgeScene, ForgeSoulOrbIcon } from "./ForgeScene";
import { useSanctuaryThemeOptionLabel } from "./sanctuaryThemeCopy";
import { FORGE_DISMISSED_ERRORS_STORAGE_KEY } from "./forgeDismissedErrors";
import {
  DISMISSING_DURATION_MS,
  MAX_VISIBLE_FORGE_STATIONS,
  createForgeDemoFixtures,
  resolveMemberErrorDismissKey,
  type ForgeSceneMember,
} from "./forgeSceneState";

const BASE_NOW_MS = Date.parse("2026-12-03T12:00:00.000Z");

function makeTeamOfSize(
  count: number,
  status: ForgeSceneMember["status"] = "running",
): ForgeSceneMember[] {
  const sprites = ["iron", "copper", "crystal"] as const;
  return Array.from({ length: count }, (_, index) => ({
    id: `member-${index + 1}`,
    name: `Bot Cổ Tự ${index + 1}`,
    roleLabel: index % 2 === 0 ? "Triển khai" : "Kiểm thử",
    instructions: "Giữ diff gọn",
    spriteId: sprites[index % sprites.length]!,
    providerLabel: index % 3 === 0 ? "Codex" : index % 3 === 1 ? "Claude" : "AGY",
    modelLabel: "default",
    status,
    sessions:
      status === "idle"
        ? []
        : [
            {
              id: `session-${index + 1}`,
              threadId: `thread-${index + 1}`,
              title: `Nhiệm vụ ${index + 1}`,
              goal: "Thực thi tác vụ",
              status,
              updatedAt: "2026-12-03T11:59:50.000Z",
            },
          ],
    activeSessionCount: status === "running" ? 1 : 0,
  }));
}

describe("ForgeScene and ForgePage", () => {
  it("frames ForgePixelSprite at 32px/48px and ForgeSoulOrbIcon at 16px across variants", async () => {
    await using screen = await render(
      <div>
        <ForgePixelSprite spriteId="iron" frame={2} scale={1} />
        <ForgePixelSprite spriteId="copper" frame={3} scale={2} />
        <ForgeSoulOrbIcon variant="attention" />
        <ForgeSoulOrbIcon variant="waiting" />
        <ForgeSoulOrbIcon variant="error" />
      </div>,
      { router: "/forge" },
    );

    const iron = screen.container.querySelector<HTMLElement>('[data-sprite-id="iron"]');
    const ironImg = iron?.querySelector("img");
    expect(iron?.style.width).toBe("32px");
    expect(ironImg?.style.width).toBe("128px");
    expect(ironImg?.style.transform).toBe("translateX(-64px)");

    const copper = screen.container.querySelector<HTMLElement>('[data-sprite-id="copper"]');
    const copperImg = copper?.querySelector("img");
    expect(copper?.style.width).toBe("48px");
    expect(copperImg?.style.width).toBe("192px");
    expect(copperImg?.style.transform).toBe("translateX(-144px)");

    const orbs = Array.from(
      screen.container.querySelectorAll<HTMLElement>("[data-soul-orb-variant]"),
    );
    expect(orbs.map((el) => el.dataset.soulOrbVariant)).toEqual(["attention", "waiting", "error"]);
    expect(orbs.map((el) => el.querySelector("img")?.style.transform)).toEqual([
      "translateX(0px)",
      "translateX(-16px)",
      "translateX(-32px)",
    ]);
  });

  it("renders three distinct active archetypes with ACTIVE state and supports keyboard Enter selection", async () => {
    const fixtures = createForgeDemoFixtures();
    const runningMembers = fixtures.members.map((member) => ({
      ...member,
      status: "running" as const,
      activeSessionCount: 1,
    }));
    const onSelectMember = vi.fn();
    await using screen = await render(
      <ForgeScene
        members={runningMembers}
        selectedMemberId={runningMembers[0]!.id}
        reducedMotion={false}
        handoffs={fixtures.handoffs}
        nowMs={BASE_NOW_MS}
        onSelectMember={onSelectMember}
      />,
      { router: "/forge" },
    );

    const canvas = screen.container.querySelector("canvas");
    expect(canvas?.getAttribute("width")).toBe("384");
    expect(canvas?.getAttribute("height")).toBe("216");
    expect(canvas?.getAttribute("aria-label")).toBe("Ancient Temple pixel sanctuary scene");

    const ironSprite = screen.container.querySelector('[data-sprite-id="iron"]');
    const copperSprite = screen.container.querySelector('[data-sprite-id="copper"]');
    const crystalSprite = screen.container.querySelector('[data-sprite-id="crystal"]');
    expect(ironSprite).not.toBeNull();
    expect(copperSprite).not.toBeNull();
    expect(crystalSprite).not.toBeNull();

    const activeButtons = screen.container.querySelectorAll('[data-visual-state="ACTIVE"]');
    expect(activeButtons).toHaveLength(3);

    const firstBot = screen.getByRole("button", { name: /Thiên Mệnh Nhân · Codex/i });
    const secondBot = screen.getByRole("button", { name: /Đạo Sĩ · Claude/i });
    await expect.element(firstBot).toHaveAttribute("aria-pressed", "true");
    await expect.element(firstBot).toHaveAttribute("data-visual-state", "ACTIVE");

    (secondBot.element() as HTMLElement).focus();
    await expect.element(secondBot).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onSelectMember).toHaveBeenCalledWith(runningMembers[1]!.id, expect.anything());
  });

  it("renders 6 main stations and 4 clickable overflow clones when 10 bots run simultaneously", async () => {
    const members = makeTeamOfSize(MAX_VISIBLE_FORGE_STATIONS + 4, "running");
    const onSelectMember = vi.fn();
    await using screen = await render(
      <ForgeScene
        members={members}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS}
        onSelectMember={onSelectMember}
      />,
      { router: "/forge" },
    );

    expect(screen.container.querySelector('[data-slot="forge-overflow-cluster"]')).toBeNull();
    expect(screen.container.querySelectorAll('[data-is-clone="false"]')).toHaveLength(6);

    const cloneButtons = Array.from(
      screen.container.querySelectorAll<HTMLButtonElement>('[data-is-clone="true"]'),
    );
    expect(cloneButtons).toHaveLength(4);

    for (const cloneButton of cloneButtons) {
      expect(cloneButton.getAttribute("data-visual-state")).toBe("ACTIVE");
      expect(cloneButton.getAttribute("aria-label")).toMatch(/Clone|Phân thân/i);
    }

    const firstClone = cloneButtons[0]!;
    await userEvent.click(firstClone);
    expect(onSelectMember).toHaveBeenCalledWith(firstClone.dataset.memberId, expect.anything());
  });

  it("renders awaiting_approval, waiting_subtask, and error as SOUL_ORB while hiding idle bots as DORMANT", async () => {
    const fixtures = createForgeDemoFixtures();
    const waitingMember: ForgeSceneMember = {
      id: "demo-waiting-bot",
      name: "Sa Tăng · Chờ nhánh",
      roleLabel: "Phối hợp",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "waiting_subtask",
      activeSessionCount: 1,
      sessions: [
        {
          id: "wait-session-1",
          threadId: "thread-wait-1",
          title: "Chờ nhánh phụ",
          goal: "Đợi bot khác",
          status: "waiting_subtask",
          updatedAt: "2026-12-03T11:58:00.000Z",
        },
      ],
    };
    const errorMember: ForgeSceneMember = {
      id: "demo-error-bot",
      name: "Bạch Cốt · Lỗi",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "crystal",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "error",
      activeSessionCount: 0,
      sessions: [
        {
          id: "err-session-1",
          threadId: "thread-err-1",
          title: "Chạy test",
          goal: "Kiểm tra",
          status: "error",
          updatedAt: "2026-12-03T11:55:00.000Z",
        },
      ],
    };
    const onSelectMember = vi.fn();
    await using screen = await render(
      <ForgeScene
        members={[...fixtures.members, waitingMember, errorMember]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS}
        onSelectMember={onSelectMember}
      />,
      { router: "/forge" },
    );

    expect(screen.container.querySelectorAll('[data-visual-state="ACTIVE"]')).toHaveLength(1);
    const attentionOrb = screen.container.querySelector(
      '[data-visual-state="SOUL_ORB"][data-orb-variant="attention"]',
    );
    const waitingOrb = screen.container.querySelector(
      '[data-visual-state="SOUL_ORB"][data-orb-variant="waiting"]',
    );
    const errorOrb = screen.container.querySelector(
      '[data-visual-state="SOUL_ORB"][data-orb-variant="error"]',
    );
    expect(attentionOrb).not.toBeNull();
    expect(waitingOrb).not.toBeNull();
    expect(errorOrb).not.toBeNull();
    expect(attentionOrb?.querySelector('[data-soul-orb-variant="attention"]')).not.toBeNull();
    expect(waitingOrb?.querySelector('[data-soul-orb-variant="waiting"]')).not.toBeNull();
    expect(errorOrb?.querySelector('[data-soul-orb-variant="error"]')).not.toBeNull();
    expect(screen.container.querySelector('[data-member-id="demo-crystal-agy"]')).toBeNull();

    await userEvent.click(errorOrb as HTMLElement);
    expect(onSelectMember).toHaveBeenCalledWith(errorMember.id, expect.anything());
  });

  it("transitions idle -> SUMMONING -> ACTIVE and expires completed after 30s using deterministic nowMs", async () => {
    const idleBot: ForgeSceneMember = {
      id: "summon-bot",
      name: "Ngộ Không",
      roleLabel: "Triển khai",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "idle",
      activeSessionCount: 0,
      sessions: [],
    };
    await using screen = await render(
      <ForgeScene
        members={[idleBot]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS}
        onSelectMember={() => undefined}
      />,
      { router: "/forge" },
    );

    expect(screen.container.querySelector('[data-member-id="summon-bot"]')).toBeNull();
    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).not.toBeNull();

    const runningBot: ForgeSceneMember = {
      ...idleBot,
      status: "running",
      activeSessionCount: 1,
      sessions: [
        {
          id: "s-run",
          threadId: "t-run",
          title: "Chạy",
          goal: "Code",
          status: "running",
          updatedAt: "2026-12-03T12:00:01.000Z",
        },
      ],
    };

    await screen.rerender(
      <ForgeScene
        members={[runningBot]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 1_000}
        onSelectMember={() => undefined}
      />,
    );
    expect(
      screen.container
        .querySelector('[data-member-id="summon-bot"]')
        ?.getAttribute("data-visual-state"),
    ).toBe("SUMMONING");

    await screen.rerender(
      <ForgeScene
        members={[runningBot]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 1_800}
        onSelectMember={() => undefined}
      />,
    );
    expect(
      screen.container
        .querySelector('[data-member-id="summon-bot"]')
        ?.getAttribute("data-visual-state"),
    ).toBe("ACTIVE");

    const completedBot: ForgeSceneMember = {
      ...runningBot,
      status: "completed",
      activeSessionCount: 0,
      sessions: [
        {
          id: "s-run",
          threadId: "t-run",
          title: "Chạy",
          goal: "Code",
          status: "completed",
          updatedAt: "2026-12-03T12:00:02.000Z",
        },
      ],
    };
    await screen.rerender(
      <ForgeScene
        members={[completedBot]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 5_000}
        onSelectMember={() => undefined}
      />,
    );
    expect(
      screen.container
        .querySelector('[data-member-id="summon-bot"]')
        ?.getAttribute("data-visual-state"),
    ).toBe("ACTIVE");

    await screen.rerender(
      <ForgeScene
        members={[completedBot]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 32_600}
        onSelectMember={() => undefined}
      />,
    );
    expect(screen.container.querySelector('[data-member-id="summon-bot"]')).toBeNull();
    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).toBeNull();

    await screen.rerender(
      <ForgeScene
        members={[completedBot]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 33_200}
        onSelectMember={() => undefined}
      />,
    );
    expect(screen.container.querySelector('[data-member-id="summon-bot"]')).toBeNull();
    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).not.toBeNull();
  });

  it("hides temple-dormant-hint while DISMISSING is active even when another bot is already DORMANT", async () => {
    const runningBot: ForgeSceneMember = {
      id: "dismiss-bot",
      name: "Ngộ Không",
      roleLabel: "Triển khai",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "running",
      activeSessionCount: 1,
      sessions: [
        {
          id: "s-run",
          threadId: "t-run",
          title: "Chạy",
          goal: "Code",
          status: "running",
          updatedAt: "2026-12-03T11:59:50.000Z",
        },
      ],
    };
    const dormantPeer: ForgeSceneMember = {
      id: "dormant-peer",
      name: "Đạo Sĩ",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "idle",
      activeSessionCount: 0,
      sessions: [],
    };

    await using screen = await render(
      <ForgeScene
        members={[runningBot, dormantPeer]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS}
        onSelectMember={() => undefined}
      />,
      { router: "/forge" },
    );

    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).toBeNull();

    const stoppedBot: ForgeSceneMember = {
      ...runningBot,
      status: "interrupted",
      activeSessionCount: 0,
      sessions: [{ ...runningBot.sessions[0]!, status: "interrupted" }],
    };

    await screen.rerender(
      <ForgeScene
        members={[stoppedBot, dormantPeer]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 1_000}
        onSelectMember={() => undefined}
      />,
    );

    expect(screen.container.querySelector('[data-member-id="dismiss-bot"]')).toBeNull();
    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).toBeNull();

    await screen.rerender(
      <ForgeScene
        members={[stoppedBot, dormantPeer]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 1_000 + DISMISSING_DURATION_MS}
        onSelectMember={() => undefined}
      />,
    );

    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).not.toBeNull();
  });

  it("shows bottom dormant hint when members exist and every bot is DORMANT", async () => {
    const dormantTeam = makeTeamOfSize(3, "idle");
    await using screen = await render(
      <ForgeScene
        members={dormantTeam}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS}
        onSelectMember={() => undefined}
      />,
      { router: "/forge" },
    );

    const hint = screen.container.querySelector('[data-slot="temple-dormant-hint"]');
    expect(hint).not.toBeNull();
    await expect.element(page.elementLocator(hint!)).toBeVisible();
  });

  it("keeps multi-session bots ACTIVE with an attention badge when running and awaiting approval together", async () => {
    const multiSessionMember: ForgeSceneMember = {
      id: "multi-bot",
      name: "Đa Phiên Tôn Giả",
      roleLabel: "Điều phối",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "awaiting_approval",
      activeSessionCount: 2,
      sessions: [
        {
          id: "s-run",
          threadId: "t-run",
          title: "Luồng chạy",
          goal: "Đang chạy",
          status: "running",
          updatedAt: "2026-12-03T11:59:50.000Z",
        },
        {
          id: "s-wait",
          threadId: "t-wait",
          title: "Luồng duyệt",
          goal: "Chờ duyệt",
          status: "awaiting_approval",
          updatedAt: "2026-12-03T11:59:55.000Z",
        },
      ],
    };

    await using screen = await render(
      <ForgeScene
        members={[multiSessionMember]}
        selectedMemberId={null}
        reducedMotion={false}
        nowMs={BASE_NOW_MS}
        onSelectMember={() => undefined}
      />,
      { router: "/forge" },
    );

    const entity = screen.container.querySelector('[data-member-id="multi-bot"]');
    expect(entity?.getAttribute("data-visual-state")).toBe("ACTIVE");
    expect(screen.container.querySelector('[data-slot="temple-attention-badge"]')).not.toBeNull();
  });

  it("uses static sprite frames and static handoff cue when reducedMotion is enabled", async () => {
    const fixtures = createForgeDemoFixtures();
    const runningMembers = fixtures.members.map((member) => ({
      ...member,
      status: "running" as const,
      activeSessionCount: 1,
    }));
    const liveHandoffs = fixtures.handoffs.map((handoff) => ({ ...handoff, live: true }));

    await using screen = await render(
      <ForgeScene
        members={runningMembers}
        selectedMemberId={runningMembers[0]!.id}
        reducedMotion={true}
        handoffs={liveHandoffs}
        nowMs={BASE_NOW_MS}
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

  it("hides dismissed error SOUL_ORBs immediately when dismissedErrorKeys matches", async () => {
    const errorMember: ForgeSceneMember = {
      id: "err-bot",
      name: "Ngộ Lỗi",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "error",
      activeSessionCount: 0,
      sessions: [
        {
          id: "err-1",
          threadId: "thread-err-1",
          title: "Lỗi kết nối",
          goal: "Kiểm tra",
          status: "error",
          updatedAt: "2026-12-03T11:58:00.000Z",
        },
      ],
    };
    const dismissKey = resolveMemberErrorDismissKey(errorMember)!;

    await using screen = await render(
      <ForgeScene
        members={[errorMember]}
        selectedMemberId={null}
        reducedMotion={true}
        dismissedErrorKeys={new Set([dismissKey])}
        nowMs={BASE_NOW_MS}
        onSelectMember={() => undefined}
      />,
      { router: "/forge" },
    );

    expect(screen.container.querySelector('[data-member-id="err-bot"]')).toBeNull();
    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).not.toBeNull();
  });

  it("keeps room, bot roster, and team list synchronized on the same selected member", async () => {
    await page.viewport(1280, 800);
    const fixtures = createForgeDemoFixtures();
    await using screen = await render(
      <ForgePage
        projectName="Harness_tnaw"
        members={fixtures.members}
        handoffs={fixtures.handoffs}
        nowMs={BASE_NOW_MS}
      />,
      { router: "/forge" },
    );

    await expect
      .element(screen.getByRole("heading", { name: /Ancient Temple|Cổ Tự/i }))
      .toBeVisible();

    const scene = page.elementLocator(screen.container.querySelector('[data-slot="forge-scene"]')!);
    const roster = screen.getByRole("region", { name: /Bot roster|Danh sách bot/i });
    const claudeOrbButton = scene.getByRole("button", { name: /^Đạo Sĩ · Claude/i });
    await userEvent.click(claudeOrbButton);
    await expect.element(claudeOrbButton).toHaveAttribute("aria-pressed", "true");
    await expect
      .element(roster.getByRole("button", { name: /Đạo Sĩ · Claude/i }))
      .toHaveAttribute("aria-pressed", "true");

    const listToggle = screen.getByRole("button", { name: /Team list|Danh sách đội/i }).first();
    await userEvent.click(listToggle);

    const teamList = screen.getByRole("region", { name: /Team list|Danh sách đội/i });
    const agyRow = teamList.getByRole("button", { name: /^Luyện Đan Sư · AGY/i });
    await userEvent.click(agyRow);
    await expect.element(agyRow).toHaveAttribute("aria-pressed", "true");

    const codexRow = teamList.getByRole("button", { name: /^Thiên Mệnh Nhân · Codex ·/i });
    await userEvent.click(codexRow);
    await expect.element(codexRow).toHaveAttribute("aria-pressed", "true");

    const roomToggle = screen.getByRole("button", { name: /^(?:Temple|Cổ Tự)$/i }).first();
    await userEvent.click(roomToggle);
    await expect
      .element(scene.getByRole("button", { name: /^Thiên Mệnh Nhân · Codex ·/i }))
      .toHaveAttribute("aria-pressed", "true");
    await expect
      .element(roster.getByRole("button", { name: /Thiên Mệnh Nhân · Codex/i }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("lists DORMANT bots in the wide right-sidebar Bot roster and assigns tasks in one click", async () => {
    await page.viewport(1280, 800);
    const fixtures = createForgeDemoFixtures();
    const onAssignMember = vi.fn();
    await using screen = await render(
      <ForgePage
        projectName="Harness_tnaw"
        members={fixtures.members}
        handoffs={fixtures.handoffs}
        nowMs={BASE_NOW_MS}
        onAssignMember={onAssignMember}
      />,
      { router: "/forge" },
    );

    expect(
      screen.container.querySelector(
        '[data-slot="forge-scene"] [data-member-id="demo-crystal-agy"]',
      ),
    ).toBeNull();

    const roster = screen.getByRole("region", { name: /Bot roster|Danh sách bot/i });
    await expect.element(roster).toBeVisible();

    const dormantButton = roster.getByRole("button", { name: /Luyện Đan Sư · AGY/i });
    await expect.element(dormantButton).toHaveAttribute("data-visual-stage", "DORMANT");
    await expect.element(dormantButton).toHaveAttribute("data-aura-hex", "#B996F7");

    await userEvent.click(dormantButton);
    await expect.element(dormantButton).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.container.querySelector('[data-slot="forge-page"]')?.getAttribute("data-view-mode"),
    ).toBe("room");

    const assignButton = screen.getByRole("button", { name: /Assign task|Giao việc/i });
    await expect.element(assignButton).toBeEnabled();
    await userEvent.click(assignButton);
    expect(onAssignMember).toHaveBeenCalledWith(
      expect.objectContaining({ id: "demo-crystal-agy" }),
    );
  });

  it("dismisses error and misconfigured SOUL_ORBs from the shrine, persists per projectScopeKey, and reappears on newer errors", async () => {
    const previous = localStorage.getItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
    localStorage.removeItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
    using _cleanup = {
      [Symbol.dispose]() {
        if (previous === null) localStorage.removeItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
        else localStorage.setItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY, previous);
      },
    };

    await page.viewport(1280, 800);
    const errorBot: ForgeSceneMember = {
      id: "err-bot",
      name: "Ngộ Lỗi",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "error",
      activeSessionCount: 0,
      sessions: [
        {
          id: "err-1",
          threadId: "thread-err-1",
          title: "Lỗi 1",
          goal: "Chạy kiểm thử",
          status: "error",
          updatedAt: "2026-12-03T11:58:00.000Z",
        },
      ],
    };
    const expectedKey = resolveMemberErrorDismissKey(errorBot)!;

    {
      await using firstMount = await render(
        <ForgePage
          projectName="Proj Alpha"
          projectScopeKey="proj-alpha"
          members={[errorBot]}
          handoffs={[]}
          nowMs={BASE_NOW_MS}
        />,
        { router: "/forge" },
      );

      const orb = firstMount.container.querySelector(
        '[data-slot="forge-scene"] [data-slot="temple-soul-orb"][data-orb-variant="error"]',
      );
      expect(orb).not.toBeNull();

      const dismissButton = firstMount.getByRole("button", {
        name: /Dismiss from shrine|Ẩn khỏi sân/i,
      });
      await expect.element(dismissButton).toBeVisible();
      await userEvent.click(dismissButton);

      expect(
        firstMount.container.querySelector('[data-slot="forge-scene"] [data-member-id="err-bot"]'),
      ).toBeNull();
      await expect.element(dismissButton).not.toBeInTheDocument();

      const storedRaw = localStorage.getItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
      expect(storedRaw).not.toBeNull();
      expect(JSON.parse(storedRaw!)).toEqual({ "proj-alpha": [expectedKey] });

      await firstMount.rerender(
        <ForgePage
          projectName="Proj Alpha"
          projectScopeKey="proj-alpha"
          members={[errorBot]}
          handoffs={[]}
          nowMs={BASE_NOW_MS + 600}
        />,
      );
      expect(
        firstMount.container.querySelector('[data-slot="temple-dormant-hint"]'),
      ).not.toBeNull();
    }

    await using reloadedMount = await render(
      <ForgePage
        projectName="Proj Alpha"
        projectScopeKey="proj-alpha"
        members={[errorBot]}
        handoffs={[]}
        nowMs={BASE_NOW_MS + 600}
      />,
      { router: "/forge" },
    );

    expect(
      reloadedMount.container.querySelector('[data-slot="forge-scene"] [data-member-id="err-bot"]'),
    ).toBeNull();
    expect(
      reloadedMount.container.querySelector('[data-slot="temple-dormant-hint"]'),
    ).not.toBeNull();

    await reloadedMount.rerender(
      <ForgePage
        projectName="Proj Beta"
        projectScopeKey="proj-beta"
        members={[errorBot]}
        handoffs={[]}
        nowMs={BASE_NOW_MS}
      />,
    );

    expect(
      reloadedMount.container.querySelector(
        '[data-slot="forge-scene"] [data-slot="temple-soul-orb"][data-orb-variant="error"]',
      ),
    ).not.toBeNull();

    const newerErrorBot: ForgeSceneMember = {
      ...errorBot,
      sessions: [
        {
          id: "err-2",
          threadId: "thread-err-2",
          title: "Lỗi 2",
          goal: "Chạy lại kiểm thử",
          status: "error",
          updatedAt: "2026-12-03T11:59:30.000Z",
        },
      ],
    };

    await reloadedMount.rerender(
      <ForgePage
        projectName="Proj Alpha"
        projectScopeKey="proj-alpha"
        members={[newerErrorBot]}
        handoffs={[]}
        nowMs={BASE_NOW_MS}
      />,
    );

    expect(
      reloadedMount.container.querySelector(
        '[data-slot="forge-scene"] [data-slot="temple-soul-orb"][data-orb-variant="error"]',
      ),
    ).not.toBeNull();
    await expect
      .element(reloadedMount.getByRole("button", { name: /Dismiss from shrine|Ẩn khỏi sân/i }))
      .toBeVisible();

    const misconfiguredBot: ForgeSceneMember = {
      id: "cfg-bot",
      name: "Bát Giới · Thiếu CLI",
      roleLabel: "Xây dựng",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "misconfigured",
      configError: "Provider CLI missing",
      activeSessionCount: 0,
      sessions: [],
    };
    await reloadedMount.rerender(
      <ForgePage
        projectName="Proj Gamma"
        projectScopeKey="proj-gamma"
        members={[misconfiguredBot]}
        handoffs={[]}
        nowMs={BASE_NOW_MS}
        onFixMemberConnection={() => undefined}
      />,
    );

    await expect
      .element(reloadedMount.getByRole("button", { name: /Fix connection|Sửa kết nối/i }))
      .toBeVisible();
    const dismissMisconfigured = reloadedMount.getByRole("button", {
      name: /Dismiss from shrine|Ẩn khỏi sân/i,
    });
    await expect.element(dismissMisconfigured).toBeVisible();
    await userEvent.click(dismissMisconfigured);
    expect(
      reloadedMount.container.querySelector('[data-slot="forge-scene"] [data-member-id="cfg-bot"]'),
    ).toBeNull();
  });

  it("keeps earlier dismissed error orbs hidden in memory across consecutive dismissals when localStorage throws", async () => {
    await page.viewport(1280, 800);
    using _getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Access denied", "SecurityError");
    });
    using _setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });

    const firstErrorBot: ForgeSceneMember = {
      id: "err-bot-1",
      name: "Ngộ Lỗi 1",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "error",
      activeSessionCount: 0,
      sessions: [
        {
          id: "err-1",
          threadId: "thread-err-1",
          title: "Lỗi 1",
          goal: "Chạy kiểm thử 1",
          status: "error",
          updatedAt: "2026-12-03T11:58:00.000Z",
        },
      ],
    };
    const secondErrorBot: ForgeSceneMember = {
      id: "err-bot-2",
      name: "Ngộ Lỗi 2",
      roleLabel: "Xây dựng",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "misconfigured",
      configError: "Provider unavailable",
      activeSessionCount: 0,
      sessions: [],
    };

    await using screen = await render(
      <ForgePage
        projectName="Proj Storage Blocked"
        projectScopeKey="proj-blocked"
        members={[firstErrorBot, secondErrorBot]}
        handoffs={[]}
        nowMs={BASE_NOW_MS}
      />,
      { router: "/forge" },
    );

    const roster = screen.getByRole("region", { name: /Bot roster|Danh sách bot/i });
    expect(
      screen.container.querySelectorAll(
        '[data-slot="forge-scene"] [data-slot="temple-soul-orb"][data-orb-variant="error"]',
      ),
    ).toHaveLength(2);

    await userEvent.click(screen.getByRole("button", { name: /Dismiss from shrine|Ẩn khỏi sân/i }));
    expect(
      screen.container.querySelector('[data-slot="forge-scene"] [data-member-id="err-bot-1"]'),
    ).toBeNull();
    expect(
      screen.container.querySelector('[data-slot="forge-scene"] [data-member-id="err-bot-2"]'),
    ).not.toBeNull();

    await userEvent.click(roster.getByRole("button", { name: /Ngộ Lỗi 2/i }));
    await userEvent.click(screen.getByRole("button", { name: /Dismiss from shrine|Ẩn khỏi sân/i }));

    expect(
      screen.container.querySelector('[data-slot="forge-scene"] [data-member-id="err-bot-1"]'),
    ).toBeNull();
    expect(
      screen.container.querySelector('[data-slot="forge-scene"] [data-member-id="err-bot-2"]'),
    ).toBeNull();
    await expect
      .element(roster.getByRole("button", { name: /Ngộ Lỗi 1/i }))
      .toHaveAttribute("data-visual-stage", "DORMANT");
    await expect
      .element(roster.getByRole("button", { name: /Ngộ Lỗi 2/i }))
      .toHaveAttribute("data-visual-stage", "DORMANT");
  });

  it("opens details in a narrow drawer, closes with Escape, and restores focus to the opener", async () => {
    await page.viewport(800, 600);
    const fixtures = createForgeDemoFixtures();
    await using screen = await render(
      <ForgePage
        projectName="Harness_tnaw"
        members={fixtures.members}
        handoffs={fixtures.handoffs}
        nowMs={BASE_NOW_MS}
      />,
      { router: "/forge" },
    );

    const scene = page.elementLocator(screen.container.querySelector('[data-slot="forge-scene"]')!);
    const claudeOrbButton = scene.getByRole("button", { name: /^Đạo Sĩ · Claude/i });
    await userEvent.click(claudeOrbButton);

    const drawer = page.getByRole("dialog");
    await expect.element(drawer).toBeVisible();

    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    await expect.element(claudeOrbButton).toHaveFocus();
  });

  it("shows all DORMANT bots in the narrow bottom roster strip, opens Sheet on click, and restores focus on Escape", async () => {
    await page.viewport(800, 600);
    const dormantTeam = makeTeamOfSize(3, "idle");
    await using screen = await render(
      <ForgePage
        projectName="Harness_tnaw"
        members={dormantTeam}
        handoffs={[]}
        nowMs={BASE_NOW_MS}
        onAssignMember={() => undefined}
      />,
      { router: "/forge" },
    );

    expect(
      screen.container.querySelectorAll(
        '[data-slot="forge-scene"] [data-slot="forge-member-station"]',
      ),
    ).toHaveLength(0);
    expect(screen.container.querySelector('[data-slot="temple-dormant-hint"]')).not.toBeNull();

    const rosterStrip = screen.getByRole("region", { name: /Bot roster|Danh sách bot/i });
    await expect.element(rosterStrip).toHaveAttribute("data-layout", "strip");
    await expect.element(rosterStrip).toBeVisible();

    const secondDormantButton = rosterStrip.getByRole("button", { name: /Bot Cổ Tự 2/i });
    await expect.element(secondDormantButton).toBeVisible();
    await userEvent.click(secondDormantButton);

    const drawer = page.getByRole("dialog");
    await expect.element(drawer).toBeVisible();
    await expect
      .element(drawer.getByRole("button", { name: /Assign task|Giao việc/i }))
      .toBeEnabled();

    await userEvent.keyboard("{Escape}");
    await expect.element(drawer).not.toBeInTheDocument();
    await expect.element(secondDormantButton).toHaveFocus();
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
    const archivedBot = screen.getByRole("button", { name: /^Thiên Mệnh Nhân · Codex/u });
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

  it("reconciles live Bot roster timestamps consistently with ForgeScene after >30s without resetting expiry timers on bot clicks", async () => {
    await page.viewport(1280, 800);
    let currentNowMs = BASE_NOW_MS;
    using _now = vi.spyOn(Date, "now").mockImplementation(() => currentNowMs);
    const expiryTimerIds = new Set<number>();
    const originalSetTimeout = window.setTimeout.bind(window);
    using _setTimeoutSpy = vi.spyOn(window, "setTimeout").mockImplementation(((
      handler: TimerHandler,
      timeout?: number,
      ...args: unknown[]
    ) => {
      const id = originalSetTimeout(handler, timeout, ...args);
      if (typeof timeout === "number" && timeout >= 15_000) {
        expiryTimerIds.add(id);
      }
      return id;
    }) as typeof window.setTimeout);
    using clearTimeoutSpy = vi.spyOn(window, "clearTimeout");

    const recentCompletedBot: ForgeSceneMember = {
      id: "recent-done",
      name: "Vừa hoàn tất",
      roleLabel: "Triển khai",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "completed",
      activeSessionCount: 0,
      sessions: [
        {
          id: "s-done-recent",
          threadId: "t-done-recent",
          title: "Xong gần đây",
          goal: "Code",
          status: "completed",
          updatedAt: new Date(BASE_NOW_MS - 5_000).toISOString(),
        },
      ],
    };
    const idlePeer: ForgeSceneMember = {
      id: "idle-peer",
      name: "Đạo Sĩ Nhàn",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "idle",
      activeSessionCount: 0,
      sessions: [],
    };

    await using screen = await render(
      <ForgePage projectName="Live Sync" members={[recentCompletedBot, idlePeer]} handoffs={[]} />,
      { router: "/forge" },
    );

    const roster = screen.getByRole("region", { name: /Bot roster|Danh sách bot/i });
    await expect
      .element(roster.getByRole("button", { name: /Vừa hoàn tất/i }))
      .toHaveAttribute("data-visual-stage", "ACTIVE");
    expect(expiryTimerIds.size).toBeGreaterThanOrEqual(2);

    const clearedBeforeClick = clearTimeoutSpy.mock.calls.filter(
      ([id]) => typeof id === "number" && expiryTimerIds.has(id),
    ).length;

    await userEvent.click(roster.getByRole("button", { name: /Đạo Sĩ Nhàn/i }));

    const clearedAfterClick = clearTimeoutSpy.mock.calls.filter(
      ([id]) => typeof id === "number" && expiryTimerIds.has(id),
    ).length;
    expect(clearedAfterClick).toBe(clearedBeforeClick);

    currentNowMs = BASE_NOW_MS + 45_000;
    const lateExpiredBot: ForgeSceneMember = {
      id: "late-expired-bot",
      name: "Đã xong từ trước",
      roleLabel: "Đánh giá",
      instructions: "",
      spriteId: "crystal",
      providerLabel: "AGY",
      modelLabel: "gemini-3-pro",
      status: "completed",
      activeSessionCount: 0,
      sessions: [
        {
          id: "s-done-late",
          threadId: "t-done-late",
          title: "Xong lâu rồi",
          goal: "Review",
          status: "completed",
          updatedAt: new Date(BASE_NOW_MS + 5_000).toISOString(),
        },
      ],
    };

    await screen.rerender(
      <ForgePage
        projectName="Live Sync"
        members={[recentCompletedBot, idlePeer, lateExpiredBot]}
        handoffs={[]}
      />,
    );

    expect(
      screen.container.querySelector('[data-slot="forge-scene"] [data-member-id="recent-done"]'),
    ).toBeNull();
    expect(
      screen.container.querySelector(
        '[data-slot="forge-scene"] [data-member-id="late-expired-bot"]',
      ),
    ).toBeNull();
    await expect
      .element(roster.getByRole("button", { name: /Vừa hoàn tất/i }))
      .toHaveAttribute("data-visual-stage", "DORMANT");
    await expect
      .element(roster.getByRole("button", { name: /Đã xong từ trước/i }))
      .toHaveAttribute("data-visual-stage", "DORMANT");
  });

  it("preserves persisted localStorage dismissed-error keys when syncState is ready, members is empty, and canPruneDismissedErrors is false", async () => {
    const previous = localStorage.getItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
    localStorage.removeItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
    using _cleanup = {
      [Symbol.dispose]() {
        if (previous === null) localStorage.removeItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
        else localStorage.setItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY, previous);
      },
    };

    await page.viewport(1280, 800);
    const errorBot: ForgeSceneMember = {
      id: "err-bot",
      name: "Ngộ Lỗi",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "error",
      activeSessionCount: 0,
      sessions: [
        {
          id: "err-1",
          threadId: "thread-err-1",
          title: "Lỗi 1",
          goal: "Kiểm tra",
          status: "error",
          updatedAt: "2026-12-03T11:58:00.000Z",
        },
      ],
    };
    const expectedKey = resolveMemberErrorDismissKey(errorBot)!;
    const seeded = { "proj-failed-read": [expectedKey] };
    localStorage.setItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY, JSON.stringify(seeded));

    await using screen = await render(
      <ForgePage
        projectName="Proj Failed Read"
        projectScopeKey="proj-failed-read"
        members={[]}
        handoffs={[]}
        syncState="ready"
        canPruneDismissedErrors={false}
        nowMs={BASE_NOW_MS}
      />,
      { router: "/forge" },
    );

    expect(JSON.parse(localStorage.getItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY)!)).toEqual(seeded);

    await screen.rerender(
      <ForgePage
        projectName="Proj Failed Read"
        projectScopeKey="proj-failed-read"
        members={[errorBot]}
        handoffs={[]}
        syncState="ready"
        canPruneDismissedErrors={true}
        nowMs={BASE_NOW_MS}
      />,
    );

    expect(
      screen.container.querySelector('[data-slot="forge-scene"] [data-member-id="err-bot"]'),
    ).toBeNull();
    expect(JSON.parse(localStorage.getItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY)!)).toEqual(seeded);
  });

  it("renders Elden Roundtable Hold sprites, soul orbs, runtime CSS palette, and empty copy under sanctuaryTheme='elden'", async () => {
    const runningBot: ForgeSceneMember = {
      id: "knight-1",
      name: "Hiệp Sĩ Codex",
      roleLabel: "Triển khai",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "running",
      activeSessionCount: 1,
      sessions: [
        {
          id: "s-k1",
          threadId: "t-k1",
          title: "Rèn mã",
          goal: "Viết test",
          status: "running",
          updatedAt: "2026-12-03T11:59:50.000Z",
        },
      ],
    };
    const waitingOrbBot: ForgeSceneMember = {
      id: "mage-1",
      name: "Pháp Sư Claude",
      roleLabel: "Nghiên cứu",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "awaiting_approval",
      activeSessionCount: 1,
      sessions: [
        {
          id: "s-m1",
          threadId: "t-m1",
          title: "Chờ duyệt",
          goal: "Xin xác nhận",
          status: "awaiting_approval",
          updatedAt: "2026-12-03T11:59:50.000Z",
        },
      ],
    };

    function ThemeOptionLabelsProbe() {
      return (
        <span data-slot="theme-option-labels">
          {useSanctuaryThemeOptionLabel("wukong")} | {useSanctuaryThemeOptionLabel("elden")}
        </span>
      );
    }

    await using screen = await render(
      <div className="forge-theme" data-sanctuary-theme="elden">
        <style>{appCss}</style>
        <ThemeOptionLabelsProbe />
        <ForgeScene
          sanctuaryTheme="elden"
          members={[runningBot, waitingOrbBot]}
          selectedMemberId="knight-1"
          reducedMotion={false}
          nowMs={BASE_NOW_MS}
          onSelectMember={vi.fn()}
        />
      </div>,
      { router: "/forge" },
    );

    const sceneEl = screen.container.querySelector<HTMLElement>('[data-slot="forge-scene"]');
    expect(sceneEl?.dataset.sanctuaryTheme).toBe("elden");
    expect(screen.container.querySelector('[data-slot="theme-option-labels"]')?.textContent).toBe(
      "Ancient Temple | Roundtable Hold",
    );

    const canvas = screen.container.querySelector("canvas");
    expect(canvas?.getAttribute("aria-label")).toBe("Roundtable Hold pixel sanctuary scene");

    const spriteImg = screen.container.querySelector<HTMLImageElement>(
      '[data-sprite-id="iron"] img',
    );
    expect(spriteImg?.getAttribute("src")).toContain("elden-knight");

    const orbImg = screen.container.querySelector<HTMLImageElement>(
      '[data-soul-orb-variant="attention"] img',
    );
    expect(orbImg?.getAttribute("src")).toContain("elden-soul-orbs");

    // Verify @theme runtime CSS override (NOT baked Wukong #121417 / #e8b85a from @theme inline)
    const computedScene = window.getComputedStyle(sceneEl!);
    expect(computedScene.backgroundColor).toBe("rgb(17, 20, 25)");
    expect(computedScene.getPropertyValue("--color-forge-ember").trim().toLowerCase()).toBe(
      "#f0c46a",
    );

    // Verify Roundtable Hold empty no_project copy
    await screen.rerender(
      <div className="forge-theme" data-sanctuary-theme="elden">
        <ForgeScene
          sanctuaryTheme="elden"
          members={[]}
          selectedMemberId={null}
          reducedMotion={false}
          nowMs={BASE_NOW_MS}
          emptyMode="no_project"
          onSelectMember={vi.fn()}
        />
      </div>,
    );
    await expect
      .element(
        screen.getByText(
          "Open a project folder to set up your Roundtable Hold team and assign tasks.",
        ),
      )
      .toBeVisible();
  });

  it("re-projects an active bot to Roundtable Hold slot coordinates without re-triggering SUMMONING on live theme switch", async () => {
    const runningBot: ForgeSceneMember = {
      id: "active-knight",
      name: "Bot Đang Chạy",
      roleLabel: "Triển khai",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "running",
      activeSessionCount: 1,
      sessions: [
        {
          id: "s-run",
          threadId: "t-run",
          title: "Chạy thật",
          goal: "Giữ phiên",
          status: "running",
          updatedAt: "2026-12-03T11:59:50.000Z",
        },
      ],
    };

    await using screen = await render(
      <ForgeScene
        sanctuaryTheme="wukong"
        members={[runningBot]}
        selectedMemberId="active-knight"
        reducedMotion={false}
        nowMs={BASE_NOW_MS}
        onSelectMember={vi.fn()}
      />,
      { router: "/forge" },
    );

    const beforeStation = screen.container.querySelector<HTMLElement>(
      '[data-member-id="active-knight"]',
    );
    expect(beforeStation?.dataset.visualState).toBe("ACTIVE");
    const slotId = beforeStation?.dataset.slotId;
    expect(slotId).toBe("code_1");

    await screen.rerender(
      <ForgeScene
        sanctuaryTheme="elden"
        members={[runningBot]}
        selectedMemberId="active-knight"
        reducedMotion={false}
        nowMs={BASE_NOW_MS + 100}
        onSelectMember={vi.fn()}
      />,
    );

    const afterStation = screen.container.querySelector<HTMLElement>(
      '[data-member-id="active-knight"]',
    );
    const eldenSlot = ROUNDTABLE_MAP_CONFIG.workSlots.find((slot) => slot.id === "code_1")!;
    expect(afterStation?.dataset.visualState).toBe("ACTIVE");
    expect(afterStation?.dataset.slotId).toBe("code_1");
    expect(afterStation?.style.left).toBe(`${eldenSlot.xPercent}%`);
    expect(afterStation?.style.top).toBe(`${eldenSlot.yPercent}%`);
  });

  it("switches sanctuary theme live from ForgePage toolbar, preserves selection & dismissed errors, persists on remount, and recovers from corrupt storage", async () => {
    const previousTheme = localStorage.getItem(SANCTUARY_THEME_STORAGE_KEY);
    const previousDismissed = localStorage.getItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
    localStorage.removeItem(SANCTUARY_THEME_STORAGE_KEY);
    localStorage.removeItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
    using _cleanup = {
      [Symbol.dispose]() {
        if (previousTheme === null) localStorage.removeItem(SANCTUARY_THEME_STORAGE_KEY);
        else localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, previousTheme);
        if (previousDismissed === null) localStorage.removeItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY);
        else localStorage.setItem(FORGE_DISMISSED_ERRORS_STORAGE_KEY, previousDismissed);
      },
    };

    await page.viewport(1280, 800);
    const runningBot: ForgeSceneMember = {
      id: "live-knight",
      name: "Chiến Binh",
      roleLabel: "Triển khai",
      instructions: "",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "running",
      activeSessionCount: 1,
      sessions: [
        {
          id: "s-live",
          threadId: "t-live",
          title: "Chạy",
          goal: "Giữ chọn",
          status: "running",
          updatedAt: "2026-12-03T11:59:50.000Z",
        },
      ],
    };
    const dismissedBot: ForgeSceneMember = {
      id: "dismissed-err",
      name: "Bot Đã Ẩn",
      roleLabel: "Kiểm thử",
      instructions: "",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "error",
      activeSessionCount: 0,
      sessions: [
        {
          id: "s-err-1",
          threadId: "t-err-1",
          title: "Lỗi 1",
          goal: "Đã ẩn",
          status: "error",
          updatedAt: "2026-12-03T11:58:00.000Z",
        },
      ],
    };
    const activeErrBot: ForgeSceneMember = {
      id: "active-err",
      name: "Bot Lỗi Mới",
      roleLabel: "Rà soát",
      instructions: "",
      spriteId: "crystal",
      providerLabel: "AGY",
      modelLabel: "gemini-3-pro",
      status: "error",
      activeSessionCount: 0,
      sessions: [
        {
          id: "s-err-2",
          threadId: "t-err-2",
          title: "Lỗi 2",
          goal: "Cần ẩn",
          status: "error",
          updatedAt: "2026-12-03T11:59:00.000Z",
        },
      ],
    };

    {
      await using screen = await render(
        <ForgePage
          projectName="Live Theme Switch"
          projectScopeKey="live-theme-switch"
          members={[runningBot, dismissedBot, activeErrBot]}
          handoffs={[]}
          initialSelectedMemberId="dismissed-err"
          nowMs={BASE_NOW_MS}
        />,
        { router: "/forge" },
      );

      // Dismiss first error orb under Cổ Tự
      await userEvent.click(screen.getByRole("button", { name: "Dismiss from shrine" }));
      expect(
        screen.container.querySelector(
          '[data-slot="forge-scene"] [data-member-id="dismissed-err"]',
        ),
      ).toBeNull();

      // Select activeErrBot, then switch live to Hội Bàn Tròn via toolbar combobox
      await userEvent.click(screen.getByRole("button", { name: /Bot Lỗi Mới · Soul orb error/i }));
      const themeSelect = screen.getByRole("combobox", { name: "Sanctuary theme" });
      await expect.element(themeSelect).toHaveValue("wukong");
      await themeSelect.selectOptions("elden");

      const pageRoot = screen.container.querySelector<HTMLElement>('[data-slot="forge-page"]');
      expect(pageRoot?.dataset.sanctuaryTheme).toBe("elden");
      await expect.element(screen.getByRole("heading", { name: "Roundtable Hold" })).toBeVisible();
      await expect
        .element(screen.getByRole("button", { name: "Roundtable", exact: true }).first())
        .toBeVisible();
      expect(screen.container.querySelector("canvas")?.getAttribute("aria-label")).toBe(
        "Roundtable Hold pixel sanctuary scene",
      );
      expect(
        screen.container
          .querySelector<HTMLImageElement>(
            '[data-slot="forge-roster-panel"] [data-sprite-id="iron"] img',
          )
          ?.getAttribute("src"),
      ).toContain("elden-knight");

      // Preserved dismissed error orb stays hidden, selected bot stays activeErrBot with Elden dismiss copy
      expect(
        screen.container.querySelector(
          '[data-slot="forge-scene"] [data-member-id="dismissed-err"]',
        ),
      ).toBeNull();
      await expect
        .element(screen.getByRole("button", { name: "Dismiss from Grace" }))
        .toBeVisible();
    }

    // Remount restores persisted "elden" theme
    {
      await using screen = await render(
        <ForgePage
          projectName="Live Theme Switch"
          projectScopeKey="live-theme-switch"
          members={[runningBot]}
          handoffs={[]}
          nowMs={BASE_NOW_MS}
        />,
        { router: "/forge" },
      );
      await expect.element(screen.getByRole("heading", { name: "Roundtable Hold" })).toBeVisible();
      expect(
        screen.container.querySelector<HTMLElement>('[data-slot="forge-page"]')?.dataset
          .sanctuaryTheme,
      ).toBe("elden");
    }

    // Corrupt / unknown storage value falls back cleanly to "wukong"
    localStorage.setItem(SANCTUARY_THEME_STORAGE_KEY, JSON.stringify("bloodborne"));
    await using fallbackScreen = await render(
      <ForgePage
        projectName="Live Theme Switch"
        projectScopeKey="live-theme-switch"
        members={[runningBot]}
        handoffs={[]}
        nowMs={BASE_NOW_MS}
      />,
      { router: "/forge" },
    );
    await expect
      .element(fallbackScreen.getByRole("heading", { name: "Ancient Temple" }))
      .toBeVisible();
    expect(
      fallbackScreen.container.querySelector<HTMLElement>('[data-slot="forge-page"]')?.dataset
        .sanctuaryTheme,
    ).toBe("wukong");
  });
});
