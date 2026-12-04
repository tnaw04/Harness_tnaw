import { describe, expect, it } from "vite-plus/test";

import { TEMPLE_MAP_CONFIG } from "./assets/pixelAssets";
import {
  COMPLETED_GRACE_PERIOD_MS,
  DISMISSING_DURATION_MS,
  FORGE_SPRITE_CATALOG,
  MAX_VISIBLE_FORGE_STATIONS,
  SUMMONING_DURATION_MS,
  createForgeDemoFixtures,
  reconcileSummonLayout,
  resolveActiveHandoffCue,
  resolveAggregatedMemberStatus,
  resolveMemberAuraHex,
  resolveMemberErrorDismissKey,
  resolveSceneSpriteFrame,
  resolveSoulOrbIconIndex,
  resolveTargetVisualState,
  type ForgeMemberSessionItem,
  type ForgeSceneHandoff,
  type ForgeSceneMember,
} from "./forgeSceneState";

const BASE_NOW_MS = Date.parse("2026-12-03T12:00:00.000Z");

function isoAtOffset(offsetMs: number): string {
  return new Date(BASE_NOW_MS + offsetMs).toISOString();
}

function makeSession(
  overrides: Partial<ForgeMemberSessionItem> & Pick<ForgeMemberSessionItem, "id" | "status">,
): ForgeMemberSessionItem {
  return {
    threadId: `thread-${overrides.id}`,
    title: `Task ${overrides.id}`,
    goal: `Goal ${overrides.id}`,
    updatedAt: isoAtOffset(-60_000),
    ...overrides,
  };
}

function makeMember(
  overrides: Partial<ForgeSceneMember> & Pick<ForgeSceneMember, "id" | "name" | "spriteId">,
): ForgeSceneMember {
  return {
    roleLabel: "Triển khai",
    instructions: "",
    providerLabel: "Codex",
    modelLabel: "gpt-5.4",
    status: "idle",
    sessions: [],
    activeSessionCount: 0,
    ...overrides,
  };
}

describe("forgeSceneState", () => {
  describe("resolveAggregatedMemberStatus", () => {
    it("returns misconfigured when a member has a provider or model config error", () => {
      const status = resolveAggregatedMemberStatus(
        [makeSession({ id: "s1", status: "running" })],
        "Provider unavailable",
      );
      expect(status).toBe("misconfigured");
    });

    it("prioritizes approval and input prompts above running and starting sessions", () => {
      expect(
        resolveAggregatedMemberStatus([
          makeSession({ id: "s1", status: "starting" }),
          makeSession({ id: "s2", status: "running" }),
          makeSession({ id: "s3", status: "awaiting_input" }),
        ]),
      ).toBe("awaiting_input");

      expect(
        resolveAggregatedMemberStatus([
          makeSession({ id: "s1", status: "running" }),
          makeSession({ id: "s2", status: "awaiting_input" }),
          makeSession({ id: "s3", status: "awaiting_approval" }),
        ]),
      ).toBe("awaiting_approval");
    });

    it("prioritizes running over waiting_subtask and starting, and falls back to latest terminal or idle", () => {
      expect(
        resolveAggregatedMemberStatus([
          makeSession({ id: "s1", status: "starting" }),
          makeSession({ id: "s2", status: "waiting_subtask" }),
          makeSession({ id: "s3", status: "running" }),
        ]),
      ).toBe("running");

      expect(
        resolveAggregatedMemberStatus([
          makeSession({
            id: "s1",
            status: "completed",
            updatedAt: "2026-11-30T00:01:00.000Z",
          }),
          makeSession({
            id: "s2",
            status: "error",
            updatedAt: "2026-11-30T00:02:00.000Z",
          }),
        ]),
      ).toBe("error");

      expect(resolveAggregatedMemberStatus([])).toBe("idle");
    });

    it("prefers a valid parsed timestamp over a malformed timestamp when finding the latest session", () => {
      const member = makeMember({
        id: "m-ts-order",
        name: "Malformed TS",
        spriteId: "iron",
        status: "idle",
        sessions: [
          makeSession({ id: "s-valid", status: "error", updatedAt: "2026-11-30T00:01:00.000Z" }),
          makeSession({ id: "s-bad", status: "completed", updatedAt: "not-a-date" }),
        ],
      });
      // Lexicographically "not-a-date" > "2026-...", yet valid timestamp must win
      expect(resolveTargetVisualState(member, BASE_NOW_MS, new Set())).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "error",
      });
      expect(resolveMemberErrorDismissKey(member)).toContain("s-valid");

      const reversed = { ...member, sessions: [...member.sessions].reverse() };
      expect(resolveTargetVisualState(reversed, BASE_NOW_MS, new Set())).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "error",
      });
      expect(resolveMemberErrorDismissKey(reversed)).toContain("s-valid");
    });
  });

  describe("resolveSceneSpriteFrame", () => {
    it("locks to a static frame when reducedMotion is enabled", () => {
      expect(resolveSceneSpriteFrame("running", 0, true)).toBe(0);
      expect(resolveSceneSpriteFrame("running", 1, true)).toBe(0);
      expect(resolveSceneSpriteFrame("running", 5, true)).toBe(0);
      expect(resolveSceneSpriteFrame("starting", 3, true)).toBe(3);
    });

    it("alternates working frames when running with motion enabled", () => {
      expect(resolveSceneSpriteFrame("running", 0, false)).toBe(1);
      expect(resolveSceneSpriteFrame("running", 1, false)).toBe(2);
      expect(resolveSceneSpriteFrame("idle", 1, false)).toBe(0);
    });
  });

  describe("temple constants, aura hex, and orb icons", () => {
    it("exports timing and work-slot capacity constants matching the temple config", () => {
      expect(COMPLETED_GRACE_PERIOD_MS).toBe(30_000);
      expect(SUMMONING_DURATION_MS).toBe(800);
      expect(DISMISSING_DURATION_MS).toBe(600);
      expect(MAX_VISIBLE_FORGE_STATIONS).toBe(TEMPLE_MAP_CONFIG.workSlots.length);
      expect(FORGE_SPRITE_CATALOG.iron.preferredRole).toBe("code");
      expect(FORGE_SPRITE_CATALOG.copper.preferredRole).toBe("read");
      expect(FORGE_SPRITE_CATALOG.crystal.preferredRole).toBe("run");
    });

    it("resolves provider aura hex deterministically for Codex, Claude, AGY, and fallback providers", () => {
      expect(resolveMemberAuraHex("Codex", "m1")).toBe("#5CE0C8");
      expect(resolveMemberAuraHex("OpenAI Codex CLI", "m2")).toBe("#5CE0C8");
      expect(resolveMemberAuraHex("Claude", "m3")).toBe("#F0A35C");
      expect(resolveMemberAuraHex("Claude Code", "m4")).toBe("#F0A35C");
      expect(resolveMemberAuraHex("Antigravity (agy)", "m5")).toBe("#B996F7");
      expect(resolveMemberAuraHex("AGY", "m6")).toBe("#B996F7");

      const legacyFirst = resolveMemberAuraHex("Legacy Provider", "bot-alpha");
      const legacySecond = resolveMemberAuraHex("Legacy Provider", "bot-alpha");
      expect(legacyFirst).not.toBe("#B996F7");
      expect(legacyFirst).toBe(legacySecond);
      expect(legacyFirst).toMatch(/^#[0-9A-F]{6}$/i);

      expect(resolveMemberAuraHex("Cursor", "bot-1")).toBe(resolveMemberAuraHex("Cursor", "bot-1"));
      expect(resolveMemberAuraHex("", "bot-2")).toMatch(/^#[0-9A-F]{6}$/i);
    });

    it("maps SoulOrbVariant to the three soul-orbs spritesheet frames", () => {
      expect(resolveSoulOrbIconIndex("attention")).toBe(0);
      expect(resolveSoulOrbIconIndex("waiting")).toBe(1);
      expect(resolveSoulOrbIconIndex("error")).toBe(2);
    });
  });

  describe("resolveTargetVisualState & resolveMemberErrorDismissKey", () => {
    it("keeps a multi-session bot with running + awaiting_approval ACTIVE with hasAttentionBadge", () => {
      const multi = makeMember({
        id: "m-multi",
        name: "Đa phiên",
        spriteId: "iron",
        status: "awaiting_approval",
        activeSessionCount: 2,
        sessions: [
          makeSession({ id: "s-run", status: "running", updatedAt: isoAtOffset(-5_000) }),
          makeSession({
            id: "s-wait",
            status: "awaiting_approval",
            updatedAt: isoAtOffset(-1_000),
          }),
        ],
      });

      const target = resolveTargetVisualState(multi, BASE_NOW_MS, new Set());
      expect(target).toEqual({
        state: "ACTIVE",
        orbVariant: null,
        hasAttentionBadge: true,
        expiresAtMs: null,
      });
      expect(resolveMemberErrorDismissKey(multi)).toBeNull();
    });

    it("maps awaiting_approval, awaiting_input, and waiting_subtask without running sessions to SOUL_ORB", () => {
      const approval = makeMember({
        id: "m-approval",
        name: "Chờ duyệt",
        spriteId: "copper",
        status: "awaiting_approval",
        sessions: [makeSession({ id: "s1", status: "awaiting_approval" })],
      });
      const input = makeMember({
        id: "m-input",
        name: "Chờ trả lời",
        spriteId: "copper",
        status: "awaiting_input",
        sessions: [makeSession({ id: "s2", status: "awaiting_input" })],
      });
      const subtask = makeMember({
        id: "m-subtask",
        name: "Chờ nhánh",
        spriteId: "crystal",
        status: "waiting_subtask",
        sessions: [makeSession({ id: "s3", status: "waiting_subtask" })],
      });

      expect(resolveTargetVisualState(approval, BASE_NOW_MS, new Set())).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "attention",
      });
      expect(resolveTargetVisualState(input, BASE_NOW_MS, new Set())).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "attention",
      });
      expect(resolveTargetVisualState(subtask, BASE_NOW_MS, new Set())).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "waiting",
      });
    });

    it("keeps a misconfigured member ACTIVE while a running or starting session is active, then shows dismissible error orb after finishing", () => {
      const misconfiguredRunning = makeMember({
        id: "m-cfg-run",
        name: "Đang chạy nhưng mất kết nối",
        spriteId: "iron",
        status: "misconfigured",
        configError: "Model not available",
        activeSessionCount: 1,
        sessions: [makeSession({ id: "s-run", status: "running", updatedAt: isoAtOffset(-5_000) })],
      });

      expect(resolveTargetVisualState(misconfiguredRunning, BASE_NOW_MS, new Set())).toEqual({
        state: "ACTIVE",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: null,
      });
      expect(resolveMemberErrorDismissKey(misconfiguredRunning)).toBeNull();

      const staleCfgKey = `misconfigured:${misconfiguredRunning.id}:Model not available`;
      expect(
        resolveTargetVisualState(misconfiguredRunning, BASE_NOW_MS, new Set([staleCfgKey])),
      ).toEqual({
        state: "ACTIVE",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: null,
      });

      const misconfiguredStartingWithApproval = {
        ...misconfiguredRunning,
        activeSessionCount: 2,
        sessions: [
          makeSession({ id: "s-start", status: "starting", updatedAt: isoAtOffset(-3_000) }),
          makeSession({
            id: "s-wait",
            status: "awaiting_approval",
            updatedAt: isoAtOffset(-1_000),
          }),
        ],
      };
      expect(
        resolveTargetVisualState(misconfiguredStartingWithApproval, BASE_NOW_MS, new Set()),
      ).toEqual({
        state: "ACTIVE",
        orbVariant: null,
        hasAttentionBadge: true,
        expiresAtMs: null,
      });
      expect(resolveMemberErrorDismissKey(misconfiguredStartingWithApproval)).toBeNull();

      const misconfiguredFinished = {
        ...misconfiguredRunning,
        activeSessionCount: 0,
        sessions: [
          makeSession({ id: "s-run", status: "completed", updatedAt: isoAtOffset(-1_000) }),
        ],
      };
      expect(resolveTargetVisualState(misconfiguredFinished, BASE_NOW_MS, new Set())).toEqual({
        state: "SOUL_ORB",
        orbVariant: "error",
        hasAttentionBadge: false,
        expiresAtMs: null,
      });
      const dismissKey = resolveMemberErrorDismissKey(misconfiguredFinished);
      expect(dismissKey).toBe(staleCfgKey);
      expect(
        resolveTargetVisualState(misconfiguredFinished, BASE_NOW_MS, new Set([dismissKey!])),
      ).toEqual({
        state: "DORMANT",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: null,
      });
    });

    it("supports dismissing error and misconfigured orbs and reappears on new failure or config change", () => {
      const failed = makeMember({
        id: "m-err",
        name: "Lỗi",
        spriteId: "iron",
        status: "error",
        sessions: [
          makeSession({ id: "s-err-1", status: "error", updatedAt: isoAtOffset(-10_000) }),
        ],
      });
      const dismissKey = resolveMemberErrorDismissKey(failed);
      expect(dismissKey).not.toBeNull();

      expect(resolveTargetVisualState(failed, BASE_NOW_MS, new Set())).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "error",
      });
      expect(resolveTargetVisualState(failed, BASE_NOW_MS, new Set([dismissKey!]))).toEqual({
        state: "DORMANT",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: null,
      });

      // Same session ID with newer updatedAt or new session ID reappears
      const retriedFailed = {
        ...failed,
        sessions: [makeSession({ id: "s-err-1", status: "error", updatedAt: isoAtOffset(-2_000) })],
      };
      expect(resolveMemberErrorDismissKey(retriedFailed)).not.toBe(dismissKey);
      expect(
        resolveTargetVisualState(retriedFailed, BASE_NOW_MS, new Set([dismissKey!])),
      ).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "error",
      });

      const newerSessionFailed = {
        ...failed,
        sessions: [
          ...failed.sessions,
          makeSession({ id: "s-err-2", status: "error", updatedAt: isoAtOffset(-1_000) }),
        ],
      };
      expect(
        resolveTargetVisualState(newerSessionFailed, BASE_NOW_MS, new Set([dismissKey!])),
      ).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "error",
      });

      const misconfigured = makeMember({
        id: "m-cfg",
        name: "Thiếu cấu hình",
        spriteId: "crystal",
        status: "misconfigured",
        configError: "Model not available",
      });
      const cfgKey = resolveMemberErrorDismissKey(misconfigured);
      expect(cfgKey).not.toBeNull();
      expect(resolveTargetVisualState(misconfigured, BASE_NOW_MS, new Set([cfgKey!])).state).toBe(
        "DORMANT",
      );

      const changedMisconfigured = { ...misconfigured, configError: "API key expired" };
      expect(resolveMemberErrorDismissKey(changedMisconfigured)).not.toBe(cfgKey);
      expect(
        resolveTargetVisualState(changedMisconfigured, BASE_NOW_MS, new Set([cfgKey!])),
      ).toMatchObject({
        state: "SOUL_ORB",
        orbVariant: "error",
      });
    });

    it("enforces the 30s completed grace period, clamps skewed future timestamps, and expires invalid updatedAt", () => {
      const withinGrace = makeMember({
        id: "m-done-fresh",
        name: "Vừa xong",
        spriteId: "iron",
        status: "completed",
        sessions: [
          makeSession({ id: "s-older", status: "stopped", updatedAt: isoAtOffset(-120_000) }),
          makeSession({ id: "s-done", status: "completed", updatedAt: isoAtOffset(-10_000) }),
        ],
      });
      expect(resolveTargetVisualState(withinGrace, BASE_NOW_MS, new Set())).toEqual({
        state: "ACTIVE",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: BASE_NOW_MS + 20_000,
      });

      const expiredGrace = makeMember({
        ...withinGrace,
        id: "m-done-old",
        sessions: [
          makeSession({ id: "s-done", status: "completed", updatedAt: isoAtOffset(-30_000) }),
        ],
      });
      expect(resolveTargetVisualState(expiredGrace, BASE_NOW_MS, new Set())).toEqual({
        state: "DORMANT",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: null,
      });

      const futureSkewed = makeMember({
        ...withinGrace,
        id: "m-done-future",
        sessions: [
          makeSession({ id: "s-done", status: "completed", updatedAt: isoAtOffset(600_000) }),
        ],
      });
      const futureTarget = resolveTargetVisualState(futureSkewed, BASE_NOW_MS, new Set());
      expect(futureTarget.state).toBe("ACTIVE");
      expect(futureTarget.expiresAtMs).toBe(BASE_NOW_MS + COMPLETED_GRACE_PERIOD_MS);

      const malformed = makeMember({
        ...withinGrace,
        id: "m-done-bad",
        sessions: [makeSession({ id: "s-done", status: "completed", updatedAt: "not-a-date" })],
      });
      expect(resolveTargetVisualState(malformed, BASE_NOW_MS, new Set())).toEqual({
        state: "DORMANT",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: null,
      });

      const missingSession = makeMember({
        id: "m-done-empty",
        name: "Không phiên",
        spriteId: "iron",
        status: "completed",
        sessions: [],
      });
      expect(resolveTargetVisualState(missingSession, BASE_NOW_MS, new Set())).toEqual({
        state: "DORMANT",
        orbVariant: null,
        hasAttentionBadge: false,
        expiresAtMs: null,
      });
    });

    it("maps interrupted, stopped, idle, and archived members to DORMANT", () => {
      for (const status of ["interrupted", "stopped", "idle"] as const) {
        const member = makeMember({
          id: `m-${status}`,
          name: status,
          spriteId: "iron",
          status,
          sessions: [makeSession({ id: `s-${status}`, status })],
        });
        expect(resolveTargetVisualState(member, BASE_NOW_MS, new Set()).state).toBe("DORMANT");
      }

      const archivedRunning = makeMember({
        id: "m-arch",
        name: "Đã lưu trữ",
        spriteId: "iron",
        status: "running",
        archivedAt: isoAtOffset(-1_000),
      });
      expect(resolveTargetVisualState(archivedRunning, BASE_NOW_MS, new Set()).state).toBe(
        "DORMANT",
      );
    });
  });

  describe("reconcileSummonLayout", () => {
    it("maps iron -> code, copper -> read, crystal -> run on initial load and excludes archived members", () => {
      const members = [
        makeMember({
          id: "m-crystal",
          name: "Luyện Đan Sư",
          spriteId: "crystal",
          status: "running",
        }),
        makeMember({ id: "m-iron", name: "Thiên Mệnh Nhân", spriteId: "iron", status: "running" }),
        makeMember({ id: "m-copper", name: "Đạo Sĩ", spriteId: "copper", status: "starting" }),
        makeMember({ id: "m-idle", name: "Nghỉ", spriteId: "iron", status: "idle" }),
        makeMember({
          id: "m-archived-run",
          name: "Lưu trữ chạy",
          spriteId: "iron",
          status: "running",
          archivedAt: isoAtOffset(-10_000),
        }),
        makeMember({
          id: "m-archived-idle",
          name: "Lưu trữ nghỉ",
          spriteId: "copper",
          status: "idle",
          archivedAt: isoAtOffset(-10_000),
        }),
      ];

      const snapshot = reconcileSummonLayout({
        members,
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      expect(snapshot.hasActiveTransitions).toBe(false);
      expect(snapshot.entities).toHaveLength(3);
      expect(snapshot.dormant.map((member) => member.id)).toEqual(["m-idle"]);

      const ironEntity = snapshot.entities.find((entity) => entity.member.id === "m-iron");
      const copperEntity = snapshot.entities.find((entity) => entity.member.id === "m-copper");
      const crystalEntity = snapshot.entities.find((entity) => entity.member.id === "m-crystal");

      expect(ironEntity).toMatchObject({
        visualState: "ACTIVE",
        slotId: "code_1",
        isClone: false,
        transitionFrame: null,
      });
      expect(copperEntity).toMatchObject({
        visualState: "ACTIVE",
        slotId: "read_1",
        isClone: false,
        transitionFrame: null,
      });
      expect(crystalEntity).toMatchObject({
        visualState: "ACTIVE",
        slotId: "run_1",
        isClone: false,
        transitionFrame: null,
      });
    });

    it("plays 5-frame SUMMONING over 800ms when transitioning from DORMANT, and skips under reducedMotion", () => {
      const idleMember = makeMember({
        id: "m-1",
        name: "Bot",
        spriteId: "iron",
        status: "idle",
      });
      const initial = reconcileSummonLayout({
        members: [idleMember],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(initial.entities).toHaveLength(0);
      expect(initial.dormant.map((m) => m.id)).toEqual(["m-1"]);

      const runningMember = { ...idleMember, status: "running" as const };
      const summon0 = reconcileSummonLayout({
        members: [runningMember],
        previous: initial,
        nowMs: BASE_NOW_MS + 1_000,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(summon0.hasActiveTransitions).toBe(true);
      expect(summon0.entities[0]).toMatchObject({
        visualState: "SUMMONING",
        slotId: "code_1",
        transitionFrame: 0,
        transitionStartedAtMs: BASE_NOW_MS + 1_000,
      });

      const frames: Array<0 | 1 | 2 | 3 | 4 | null> = [];
      let prev = summon0;
      for (const offset of [160, 320, 480, 640]) {
        prev = reconcileSummonLayout({
          members: [runningMember],
          previous: prev,
          nowMs: BASE_NOW_MS + 1_000 + offset,
          reducedMotion: false,
          dismissedErrorKeys: new Set(),
        });
        expect(prev.entities[0]?.visualState).toBe("SUMMONING");
        frames.push(prev.entities[0]?.transitionFrame ?? null);
      }
      expect(frames).toEqual([1, 2, 3, 4]);

      const active = reconcileSummonLayout({
        members: [runningMember],
        previous: prev,
        nowMs: BASE_NOW_MS + 1_000 + SUMMONING_DURATION_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(active.hasActiveTransitions).toBe(false);
      expect(active.entities[0]).toMatchObject({
        visualState: "ACTIVE",
        slotId: "code_1",
        transitionFrame: null,
        transitionStartedAtMs: null,
      });

      const reduced = reconcileSummonLayout({
        members: [runningMember],
        previous: initial,
        nowMs: BASE_NOW_MS + 1_000,
        reducedMotion: true,
        dismissedErrorKeys: new Set(),
      });
      expect(reduced.hasActiveTransitions).toBe(false);
      expect(reduced.entities[0]).toMatchObject({
        visualState: "ACTIVE",
        transitionFrame: null,
      });
    });

    it("keeps multi-session bot ACTIVE on its WorkSlot with hasAttentionBadge instead of vacating to SOUL_ORB", () => {
      const multi = makeMember({
        id: "m-multi",
        name: "Đa phiên",
        spriteId: "copper",
        status: "awaiting_approval",
        activeSessionCount: 2,
        sessions: [
          makeSession({ id: "s1", status: "running" }),
          makeSession({ id: "s2", status: "awaiting_approval" }),
        ],
      });

      const snapshot = reconcileSummonLayout({
        members: [multi],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      expect(snapshot.entities[0]).toMatchObject({
        visualState: "ACTIVE",
        slotId: "read_1",
        orbVariant: null,
        hasAttentionBadge: true,
        isClone: false,
      });
    });

    it("vacates WorkSlot immediately to SOUL_ORB when running stops leaving awaiting_approval", () => {
      const running = makeMember({
        id: "m-1",
        name: "Đạo Sĩ",
        spriteId: "copper",
        status: "running",
        sessions: [makeSession({ id: "s1", status: "running" })],
      });
      const initial = reconcileSummonLayout({
        members: [running],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(initial.entities[0]?.slotId).toBe("read_1");

      const awaiting = {
        ...running,
        status: "awaiting_approval" as const,
        sessions: [makeSession({ id: "s1", status: "awaiting_approval" })],
      };
      const newcomer = makeMember({
        id: "m-2",
        name: "Đạo Sĩ 2",
        spriteId: "copper",
        status: "running",
      });
      const next = reconcileSummonLayout({
        members: [awaiting, newcomer],
        previous: initial,
        nowMs: BASE_NOW_MS + 1_000,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      const orbEntity = next.entities.find((entity) => entity.member.id === "m-1");
      const newcomerEntity = next.entities.find((entity) => entity.member.id === "m-2");
      expect(orbEntity).toMatchObject({
        visualState: "SOUL_ORB",
        orbVariant: "attention",
        slotId: null,
        isClone: false,
      });
      expect(newcomerEntity).toMatchObject({
        visualState: "SUMMONING",
        slotId: "read_1",
      });
    });

    it("dismisses error/misconfigured orbs through DISMISSING (600ms) -> DORMANT and reappears on new failure", () => {
      const errorMember = makeMember({
        id: "m-err",
        name: "Lỗi",
        spriteId: "iron",
        status: "error",
        sessions: [makeSession({ id: "s1", status: "error", updatedAt: isoAtOffset(-10_000) })],
      });
      const initial = reconcileSummonLayout({
        members: [errorMember],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(initial.entities[0]).toMatchObject({
        visualState: "SOUL_ORB",
        orbVariant: "error",
      });

      const dismissKey = resolveMemberErrorDismissKey(errorMember)!;
      const dismissing0 = reconcileSummonLayout({
        members: [errorMember],
        previous: initial,
        nowMs: BASE_NOW_MS + 1_000,
        reducedMotion: false,
        dismissedErrorKeys: new Set([dismissKey]),
      });
      expect(dismissing0.hasActiveTransitions).toBe(true);
      expect(dismissing0.entities[0]).toMatchObject({
        visualState: "DISMISSING",
        slotId: null,
        transitionFrame: 4,
        transitionStartedAtMs: BASE_NOW_MS + 1_000,
      });

      const dismissedDone = reconcileSummonLayout({
        members: [errorMember],
        previous: dismissing0,
        nowMs: BASE_NOW_MS + 1_000 + DISMISSING_DURATION_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set([dismissKey]),
      });
      expect(dismissedDone.hasActiveTransitions).toBe(false);
      expect(dismissedDone.entities).toHaveLength(0);
      expect(dismissedDone.dormant.map((m) => m.id)).toEqual(["m-err"]);

      // On reload with dismissed key, skips DISMISSING directly into dormant
      const reloadDismissed = reconcileSummonLayout({
        members: [errorMember],
        previous: null,
        nowMs: BASE_NOW_MS + 2_000,
        reducedMotion: false,
        dismissedErrorKeys: new Set([dismissKey]),
      });
      expect(reloadDismissed.hasActiveTransitions).toBe(false);
      expect(reloadDismissed.entities).toHaveLength(0);
      expect(reloadDismissed.dormant.map((m) => m.id)).toEqual(["m-err"]);

      // New failed session causes orb to reappear
      const newErrorMember = {
        ...errorMember,
        sessions: [
          ...errorMember.sessions,
          makeSession({ id: "s2", status: "error", updatedAt: isoAtOffset(5_000) }),
        ],
      };
      const reappeared = reconcileSummonLayout({
        members: [newErrorMember],
        previous: dismissedDone,
        nowMs: BASE_NOW_MS + 6_000,
        reducedMotion: false,
        dismissedErrorKeys: new Set([dismissKey]),
      });
      expect(reappeared.entities[0]).toMatchObject({
        visualState: "SOUL_ORB",
        orbVariant: "error",
      });
    });

    it("handles completed 30s grace period transitions, reload expiry, malformed timestamps, and future clamping", () => {
      const doneRecent = makeMember({
        id: "m-done",
        name: "Hoàn tất",
        spriteId: "iron",
        status: "completed",
        sessions: [makeSession({ id: "s1", status: "completed", updatedAt: isoAtOffset(-20_000) })],
      });
      const activeSnap = reconcileSummonLayout({
        members: [doneRecent],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(activeSnap.entities[0]?.visualState).toBe("ACTIVE");
      expect(activeSnap.nextExpiryMs).toBe(BASE_NOW_MS + 10_000);

      // Crossing 30s triggers DISMISSING -> DORMANT
      const expiredSnap = reconcileSummonLayout({
        members: [doneRecent],
        previous: activeSnap,
        nowMs: BASE_NOW_MS + 10_000,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(expiredSnap.hasActiveTransitions).toBe(true);
      expect(expiredSnap.entities[0]).toMatchObject({
        visualState: "DISMISSING",
        slotId: null,
        transitionFrame: 4,
      });
      expect(expiredSnap.nextExpiryMs).toBeNull();

      const dormantAfterDismiss = reconcileSummonLayout({
        members: [doneRecent],
        previous: expiredSnap,
        nowMs: BASE_NOW_MS + 10_000 + DISMISSING_DURATION_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(dormantAfterDismiss.hasActiveTransitions).toBe(false);
      expect(dormantAfterDismiss.entities).toHaveLength(0);
      expect(dormantAfterDismiss.dormant.map((m) => m.id)).toEqual(["m-done"]);

      // Reload past 30s or with malformed updatedAt goes straight to DORMANT without NaN
      const doneOld = {
        ...doneRecent,
        id: "m-old",
        sessions: [makeSession({ id: "s2", status: "completed", updatedAt: isoAtOffset(-35_000) })],
      };
      const doneBad = {
        ...doneRecent,
        id: "m-bad",
        sessions: [makeSession({ id: "s3", status: "completed", updatedAt: "bad-ts" })],
      };
      const doneFuture = {
        ...doneRecent,
        id: "m-future",
        sessions: [
          makeSession({ id: "s4", status: "completed", updatedAt: isoAtOffset(3_600_000) }),
        ],
      };

      const edgeSnap = reconcileSummonLayout({
        members: [doneOld, doneBad, doneFuture],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(edgeSnap.dormant.map((m) => m.id)).toEqual(["m-old", "m-bad"]);
      expect(edgeSnap.entities.map((e) => e.member.id)).toEqual(["m-future"]);
      expect(Number.isNaN(edgeSnap.nextExpiryMs)).toBe(false);
      expect(edgeSnap.nextExpiryMs).toBe(BASE_NOW_MS + COMPLETED_GRACE_PERIOD_MS);
    });

    it("releases WorkSlot immediately on interrupted/stopped/idle with DISMISSING (4 -> 0) and skips on reload or reducedMotion", () => {
      const m1 = makeMember({ id: "m1", name: "Bot 1", spriteId: "iron", status: "running" });
      const initial = reconcileSummonLayout({
        members: [m1],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(initial.entities[0]?.slotId).toBe("code_1");

      // Stop m1 (interrupted) while m2 simultaneously starts running -> m2 claims code_1 immediately!
      const m1Stopped = { ...m1, status: "interrupted" as const };
      const m2Running = makeMember({
        id: "m2",
        name: "Bot 2",
        spriteId: "iron",
        status: "running",
      });

      const step0 = reconcileSummonLayout({
        members: [m1Stopped, m2Running],
        previous: initial,
        nowMs: BASE_NOW_MS + 1_000,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      const m1Dismiss0 = step0.entities.find((e) => e.member.id === "m1");
      const m2Summon0 = step0.entities.find((e) => e.member.id === "m2");

      expect(m1Dismiss0).toMatchObject({
        visualState: "DISMISSING",
        slotId: null,
        isClone: false,
        transitionFrame: 4,
      });
      expect(m2Summon0).toMatchObject({
        visualState: "SUMMONING",
        slotId: "code_1",
        isClone: false,
      });

      const dismissFrames: Array<0 | 1 | 2 | 3 | 4 | null> = [];
      let prev = step0;
      for (const offset of [120, 240, 360, 480]) {
        prev = reconcileSummonLayout({
          members: [m1Stopped, m2Running],
          previous: prev,
          nowMs: BASE_NOW_MS + 1_000 + offset,
          reducedMotion: false,
          dismissedErrorKeys: new Set(),
        });
        const ent = prev.entities.find((e) => e.member.id === "m1");
        expect(ent?.visualState).toBe("DISMISSING");
        dismissFrames.push(ent?.transitionFrame ?? null);
      }
      expect(dismissFrames).toEqual([3, 2, 1, 0]);

      const stepEnd = reconcileSummonLayout({
        members: [m1Stopped, m2Running],
        previous: prev,
        nowMs: BASE_NOW_MS + 1_000 + DISMISSING_DURATION_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(stepEnd.dormant.map((m) => m.id)).toEqual(["m1"]);
      expect(stepEnd.entities.map((e) => e.member.id)).toEqual(["m2"]);

      // ReducedMotion skips DISMISSING straight to dormant
      const reducedStop = reconcileSummonLayout({
        members: [m1Stopped],
        previous: initial,
        nowMs: BASE_NOW_MS + 1_000,
        reducedMotion: true,
        dismissedErrorKeys: new Set(),
      });
      expect(reducedStop.hasActiveTransitions).toBe(false);
      expect(reducedStop.entities).toHaveLength(0);
      expect(reducedStop.dormant.map((m) => m.id)).toEqual(["m1"]);

      // Reload with interrupted/stopped/idle enters dormant directly
      const reloadStopped = reconcileSummonLayout({
        members: [
          m1Stopped,
          makeMember({ id: "m-stop", name: "Stopped", spriteId: "copper", status: "stopped" }),
          makeMember({ id: "m-idle", name: "Idle", spriteId: "crystal", status: "idle" }),
        ],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(reloadStopped.hasActiveTransitions).toBe(false);
      expect(reloadStopped.entities).toHaveLength(0);
      expect(reloadStopped.dormant).toHaveLength(3);
    });

    it("places 15 running bots in 6 WorkSlots + 9 unique spiral Clones within [8, 92] and keeps WorkSlot stability when one stops", () => {
      const sprites = ["iron", "copper", "crystal"] as const;
      const members = Array.from({ length: 15 }, (_, index) =>
        makeMember({
          id: `run-${index + 1}`,
          name: `Bot ${index + 1}`,
          spriteId: sprites[index % 3]!,
          status: "running",
        }),
      );

      const snapshot = reconcileSummonLayout({
        members,
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      expect(snapshot.entities).toHaveLength(15);
      const slotted = snapshot.entities.filter((e) => !e.isClone);
      const clones = snapshot.entities.filter((e) => e.isClone);
      expect(slotted).toHaveLength(6);
      expect(clones).toHaveLength(9);

      const coordKeys = new Set<string>();
      for (const entity of snapshot.entities) {
        expect(entity.xPercent).toBeGreaterThanOrEqual(8);
        expect(entity.xPercent).toBeLessThanOrEqual(92);
        expect(entity.yPercent).toBeGreaterThanOrEqual(8);
        expect(entity.yPercent).toBeLessThanOrEqual(92);
        coordKeys.add(`${entity.xPercent.toFixed(2)},${entity.yPercent.toFixed(2)}`);
      }
      expect(coordKeys.size).toBe(15);

      for (const clone of clones) {
        expect(clone.slotId).toBeNull();
        const distShrine = Math.hypot(
          clone.xPercent - TEMPLE_MAP_CONFIG.centerShrine.xPercent,
          clone.yPercent - TEMPLE_MAP_CONFIG.centerShrine.yPercent,
        );
        expect(distShrine).toBeGreaterThanOrEqual(11);
        for (const slot of TEMPLE_MAP_CONFIG.workSlots) {
          expect(
            Math.hypot(clone.xPercent - slot.xPercent, clone.yPercent - slot.yPercent),
          ).toBeGreaterThanOrEqual(9);
        }
      }

      // Stop the first WorkSlot occupant -> remaining 5 WorkSlot occupants keep their exact slotId
      const stoppedId = slotted[0]!.member.id;
      const expectedRemainingSlots = new Map(
        slotted.slice(1).map((entity) => [entity.member.id, entity.slotId]),
      );
      const updatedMembers = members.map((member) =>
        member.id === stoppedId ? { ...member, status: "interrupted" as const } : member,
      );
      const afterStop = reconcileSummonLayout({
        members: updatedMembers,
        previous: snapshot,
        nowMs: BASE_NOW_MS + 500,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      for (const [memberId, slotId] of expectedRemainingSlots) {
        const entity = afterStop.entities.find((e) => e.member.id === memberId);
        expect(entity?.slotId).toBe(slotId);
        expect(entity?.isClone).toBe(false);
      }
    });

    it("places 16 simultaneous SOUL_ORBs across 2 non-overlapping rings around centerShrine within [8, 92]", () => {
      const members = Array.from({ length: 16 }, (_, index) =>
        makeMember({
          id: `orb-${index + 1}`,
          name: `Orb ${index + 1}`,
          spriteId: "copper",
          status:
            index % 3 === 0 ? "awaiting_approval" : index % 3 === 1 ? "waiting_subtask" : "error",
        }),
      );

      const snapshot = reconcileSummonLayout({
        members,
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      expect(snapshot.entities).toHaveLength(16);
      const coordKeys = new Set<string>();
      const ringRadiiRatios: number[] = [];

      for (const entity of snapshot.entities) {
        expect(entity.visualState).toBe("SOUL_ORB");
        expect(entity.xPercent).toBeGreaterThanOrEqual(8);
        expect(entity.xPercent).toBeLessThanOrEqual(92);
        expect(entity.yPercent).toBeGreaterThanOrEqual(8);
        expect(entity.yPercent).toBeLessThanOrEqual(92);
        coordKeys.add(`${entity.xPercent.toFixed(2)},${entity.yPercent.toFixed(2)}`);

        const dx =
          (entity.xPercent - TEMPLE_MAP_CONFIG.centerShrine.xPercent) /
          TEMPLE_MAP_CONFIG.centerShrine.orbRadiusXPercent;
        const dy =
          (entity.yPercent - TEMPLE_MAP_CONFIG.centerShrine.yPercent) /
          TEMPLE_MAP_CONFIG.centerShrine.orbRadiusYPercent;
        ringRadiiRatios.push(Number(Math.hypot(dx, dy).toFixed(2)));
      }

      expect(coordKeys.size).toBe(16);
      expect(ringRadiiRatios.filter((r) => Math.abs(r - 1) < 0.05)).toHaveLength(12);
      expect(ringRadiiRatios.filter((r) => Math.abs(r - 1.45) < 0.05)).toHaveLength(4);
    });
  });

  describe("resolveActiveHandoffCue", () => {
    const baseHandoff: ForgeSceneHandoff = {
      id: "handoff-1",
      sequence: 10,
      sourceMemberId: "m-active",
      targetMemberId: "m-orb",
      sourceLabel: "Thiên Mệnh Nhân",
      targetLabel: "Đạo Sĩ",
      sourceThreadId: "thread-1",
      targetThreadId: "thread-2",
      goalSummary: "Kiểm tra diff cho PR",
      status: "active",
      createdAt: "2026-12-03T12:00:00.000Z",
      live: true,
    };

    it("ignores non-live or already-seen handoffs", () => {
      const snap = reconcileSummonLayout({
        members: [
          makeMember({ id: "m-active", name: "A", spriteId: "iron", status: "running" }),
          makeMember({ id: "m-orb", name: "B", spriteId: "copper", status: "awaiting_approval" }),
        ],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      expect(
        resolveActiveHandoffCue([{ ...baseHandoff, live: false }], new Set(), snap.entities, false),
      ).toBeNull();
      expect(
        resolveActiveHandoffCue([baseHandoff], new Set(["handoff-1"]), snap.entities, false),
      ).toBeNull();
    });

    it("returns scroll/static between visible ACTIVE/Clone/SOUL_ORB entities and feed-only when either side is DORMANT or DISMISSING", () => {
      const mActive = makeMember({
        id: "m-active",
        name: "A",
        spriteId: "iron",
        status: "running",
      });
      const mOrb = makeMember({
        id: "m-orb",
        name: "B",
        spriteId: "copper",
        status: "awaiting_approval",
      });
      const mDismiss = makeMember({
        id: "m-dismiss",
        name: "C",
        spriteId: "crystal",
        status: "running",
      });
      const mDormant = makeMember({ id: "m-dormant", name: "D", spriteId: "iron", status: "idle" });

      const initial = reconcileSummonLayout({
        members: [mActive, mOrb, mDismiss, mDormant],
        previous: null,
        nowMs: BASE_NOW_MS,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });

      const scrollCue = resolveActiveHandoffCue([baseHandoff], new Set(), initial.entities, false);
      expect(scrollCue?.mode).toBe("scroll");
      expect(scrollCue?.fromPoint).not.toBeNull();
      expect(scrollCue?.toPoint).not.toBeNull();

      const staticCue = resolveActiveHandoffCue([baseHandoff], new Set(), initial.entities, true);
      expect(staticCue?.mode).toBe("static");

      // DORMANT endpoint -> feed-only
      expect(
        resolveActiveHandoffCue(
          [{ ...baseHandoff, targetMemberId: "m-dormant" }],
          new Set(),
          initial.entities,
          false,
        )?.mode,
      ).toBe("feed-only");

      // null endpoint -> feed-only
      expect(
        resolveActiveHandoffCue(
          [{ ...baseHandoff, targetMemberId: null }],
          new Set(),
          initial.entities,
          false,
        )?.mode,
      ).toBe("feed-only");

      // DISMISSING endpoint -> feed-only
      const dismissingSnap = reconcileSummonLayout({
        members: [mActive, mOrb, { ...mDismiss, status: "interrupted" }, mDormant],
        previous: initial,
        nowMs: BASE_NOW_MS + 100,
        reducedMotion: false,
        dismissedErrorKeys: new Set(),
      });
      expect(
        dismissingSnap.entities.find((entity) => entity.member.id === "m-dismiss")?.visualState,
      ).toBe("DISMISSING");
      expect(
        resolveActiveHandoffCue(
          [{ ...baseHandoff, targetMemberId: "m-dismiss" }],
          new Set(),
          dismissingSnap.entities,
          false,
        )?.mode,
      ).toBe("feed-only");
    });
  });

  it("provides demo fixtures with all three pixel sprites", () => {
    const fixtures = createForgeDemoFixtures();
    expect(fixtures.members.map((member) => member.spriteId)).toEqual([
      "iron",
      "copper",
      "crystal",
    ]);
  });
});
