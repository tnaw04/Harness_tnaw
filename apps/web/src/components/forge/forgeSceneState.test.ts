import { describe, expect, it } from "vite-plus/test";

import {
  MAX_VISIBLE_FORGE_STATIONS,
  assignMembersToStations,
  createForgeDemoFixtures,
  resolveActiveHandoffCue,
  resolveAggregatedMemberStatus,
  resolveSceneSpriteFrame,
  type ForgeMemberSessionItem,
  type ForgeSceneHandoff,
  type ForgeSceneMember,
} from "./forgeSceneState";

function makeSession(
  overrides: Partial<ForgeMemberSessionItem> & Pick<ForgeMemberSessionItem, "id" | "status">,
): ForgeMemberSessionItem {
  return {
    threadId: `thread-${overrides.id}`,
    title: `Task ${overrides.id}`,
    goal: `Goal ${overrides.id}`,
    updatedAt: "2026-11-30T00:00:00.000Z",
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
  });

  describe("assignMembersToStations", () => {
    it("maps iron, copper, and crystal sprites to their matching primary workshop stations", () => {
      const members = [
        makeMember({ id: "m-crystal", name: "AGY", spriteId: "crystal" }),
        makeMember({ id: "m-iron", name: "Codex", spriteId: "iron" }),
        makeMember({ id: "m-copper", name: "Claude", spriteId: "copper" }),
      ];

      const layout = assignMembersToStations(members);
      expect(layout.overflow).toHaveLength(0);
      expect(layout.placed.find((item) => item.member.id === "m-iron")?.station.kind).toBe("anvil");
      expect(layout.placed.find((item) => item.member.id === "m-copper")?.station.kind).toBe(
        "scribe",
      );
      expect(layout.placed.find((item) => item.member.id === "m-crystal")?.station.kind).toBe(
        "crystal",
      );
    });

    it("places members beyond room capacity into overflow while keeping duplicate sprites distinct", () => {
      const members = Array.from({ length: 12 }, (_, index) =>
        makeMember({
          id: `bot-${index + 1}`,
          name: `Codex #${index + 1}`,
          spriteId: "iron",
        }),
      );

      const layout = assignMembersToStations(members);
      expect(layout.placed).toHaveLength(MAX_VISIBLE_FORGE_STATIONS);
      expect(layout.overflow).toHaveLength(12 - MAX_VISIBLE_FORGE_STATIONS);
      expect(new Set(layout.placed.map((item) => item.member.id)).size).toBe(
        MAX_VISIBLE_FORGE_STATIONS,
      );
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

  describe("resolveActiveHandoffCue", () => {
    const baseHandoff: ForgeSceneHandoff = {
      id: "handoff-1",
      sequence: 10,
      sourceMemberId: "m-iron",
      targetMemberId: "m-copper",
      sourceLabel: "Codex",
      targetLabel: "Claude",
      sourceThreadId: "thread-1",
      targetThreadId: "thread-2",
      goalSummary: "Kiểm tra diff cho PR",
      status: "active",
      createdAt: "2026-11-30T00:05:00.000Z",
      live: true,
    };

    it("does not animate snapshot or already-seen handoffs", () => {
      const placed = assignMembersToStations([
        makeMember({ id: "m-iron", name: "Codex", spriteId: "iron" }),
        makeMember({ id: "m-copper", name: "Claude", spriteId: "copper" }),
      ]).placed;

      expect(
        resolveActiveHandoffCue([{ ...baseHandoff, live: false }], new Set(), placed, false),
      ).toBeNull();
      expect(
        resolveActiveHandoffCue([baseHandoff], new Set(["handoff-1"]), placed, false),
      ).toBeNull();
    });

    it("uses scroll arc when motion is enabled, static indicator under reducedMotion, and feed-only if unplaced", () => {
      const placed = assignMembersToStations([
        makeMember({ id: "m-iron", name: "Codex", spriteId: "iron" }),
        makeMember({ id: "m-copper", name: "Claude", spriteId: "copper" }),
      ]).placed;

      expect(resolveActiveHandoffCue([baseHandoff], new Set(), placed, false)?.mode).toBe("scroll");
      expect(resolveActiveHandoffCue([baseHandoff], new Set(), placed, true)?.mode).toBe("static");
      expect(
        resolveActiveHandoffCue(
          [{ ...baseHandoff, targetMemberId: null }],
          new Set(),
          placed,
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
