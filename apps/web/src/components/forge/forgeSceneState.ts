import {
  TEMPLE_MAP_CONFIG,
  type SanctuaryMapId,
  type TempleMapConfig,
  type TempleWorkSlotConfig,
  type TempleWorkSlotRole,
} from "./assets/pixelAssets";

export type ForgeSpriteId = "iron" | "copper" | "crystal";

export type AgentVisualState = "DORMANT" | "SUMMONING" | "ACTIVE" | "DISMISSING" | "SOUL_ORB";

export type SoulOrbVariant = "attention" | "waiting" | "error";

export const COMPLETED_GRACE_PERIOD_MS = 30_000;
export const SUMMONING_DURATION_MS = 800;
export const DISMISSING_DURATION_MS = 600;

export type ForgeMemberActivityStatus =
  | "idle"
  | "starting"
  | "running"
  | "awaiting_approval"
  | "awaiting_input"
  | "waiting_subtask"
  | "completed"
  | "error"
  | "interrupted"
  | "stopped"
  | "misconfigured";

export type ForgeRoomSyncState = "ready" | "syncing" | "disconnected";

export interface ForgeMemberSessionItem {
  readonly id: string;
  readonly threadId: string;
  readonly title: string;
  readonly goal: string;
  readonly status: ForgeMemberActivityStatus;
  readonly updatedAt: string;
  readonly errorMessage?: string | null;
  readonly hasDiff?: boolean;
  readonly threadAvailable?: boolean;
  readonly pendingActionLabel?: string | null;
  readonly retryOf?: string | null;
  readonly retryable?: boolean;
}

export interface ForgeSceneMember {
  readonly id: string;
  readonly name: string;
  readonly roleLabel: string;
  readonly instructions: string;
  readonly spriteId: ForgeSpriteId;
  readonly providerLabel: string;
  readonly modelLabel: string;
  readonly status: ForgeMemberActivityStatus;
  readonly configError?: string | null;
  readonly sessions: readonly ForgeMemberSessionItem[];
  readonly activeSessionCount: number;
  readonly revision?: number;
  readonly archivedAt?: string | null;
}

export interface ForgeSceneHandoff {
  readonly id: string;
  readonly sequence: number;
  readonly sourceMemberId: string | null;
  readonly targetMemberId: string | null;
  readonly sourceLabel: string;
  readonly targetLabel: string;
  readonly sourceThreadId: string;
  readonly targetThreadId: string;
  readonly goalSummary: string;
  readonly status: "active" | "completed" | "error";
  readonly createdAt: string;
  readonly live?: boolean;
}

export interface SummonEntityLayout {
  readonly member: ForgeSceneMember;
  readonly visualState: AgentVisualState;
  readonly xPercent: number;
  readonly yPercent: number;
  readonly slotId: string | null;
  readonly isClone: boolean;
  readonly orbVariant: SoulOrbVariant | null;
  readonly hasAttentionBadge: boolean;
  readonly auraHex: string;
  readonly transitionFrame: 0 | 1 | 2 | 3 | 4 | null;
  readonly transitionStartedAtMs: number | null;
}

export interface SummonLayoutSnapshot {
  readonly mapId: SanctuaryMapId;
  readonly entities: readonly SummonEntityLayout[];
  readonly dormant: readonly ForgeSceneMember[];
  readonly nextExpiryMs: number | null;
  readonly hasActiveTransitions: boolean;
}

export interface ForgeHandoffPoint {
  readonly xPercent: number;
  readonly yPercent: number;
}

export interface ForgeActiveHandoffCue {
  readonly handoff: ForgeSceneHandoff;
  readonly mode: "scroll" | "static" | "feed-only";
  readonly fromPoint: ForgeHandoffPoint | null;
  readonly toPoint: ForgeHandoffPoint | null;
}

export const MAX_VISIBLE_FORGE_STATIONS = TEMPLE_MAP_CONFIG.workSlots.length;

export const FORGE_SPRITE_CATALOG: Readonly<
  Record<
    ForgeSpriteId,
    {
      readonly id: ForgeSpriteId;
      readonly preferredRole: TempleWorkSlotRole;
      readonly accentHex: string;
      readonly suggestedCli: string;
    }
  >
> = {
  iron: {
    id: "iron",
    preferredRole: "code",
    accentHex: "#5CE0C8",
    suggestedCli: "Codex",
  },
  copper: {
    id: "copper",
    preferredRole: "read",
    accentHex: "#F0A35C",
    suggestedCli: "Claude",
  },
  crystal: {
    id: "crystal",
    preferredRole: "run",
    accentHex: "#B996F7",
    suggestedCli: "AGY",
  },
};

const ACTIVE_STATUS_PRIORITY: readonly ForgeMemberActivityStatus[] = [
  "awaiting_approval",
  "awaiting_input",
  "running",
  "waiting_subtask",
  "starting",
];

const FALLBACK_AURA_PALETTE = [
  "#6AD3D6",
  "#E8B85A",
  "#F07A7A",
  "#8CD97C",
  "#78A9FF",
  "#F08AC8",
] as const;

const SCENE_MIN_PERCENT = 8;
const SCENE_MAX_PERCENT = 92;
const FIRST_ORB_RING_CAPACITY = 12;
const SECOND_ORB_RING_SCALE = 1.45;
const SHRINE_EXCLUSION_RADIUS = 11;
const WORK_SLOT_EXCLUSION_RADIUS = 9;
const CLONE_MIN_SPACING = 4;

function clampScenePercent(value: number): number {
  const clamped = Math.min(SCENE_MAX_PERCENT, Math.max(SCENE_MIN_PERCENT, value));
  return Math.round(clamped * 100) / 100;
}

function isCourtyardTileClear(
  xPercent: number,
  yPercent: number,
  mapConfig: TempleMapConfig,
  occupiedPoints: readonly ForgeHandoffPoint[] = [],
): boolean {
  const centerX = mapConfig.centerShrine.xPercent;
  const centerY = mapConfig.centerShrine.yPercent;
  if (Math.hypot(xPercent - centerX, yPercent - centerY) < SHRINE_EXCLUSION_RADIUS) {
    return false;
  }
  const overlapsSlot = mapConfig.workSlots.some(
    (slot) =>
      Math.hypot(xPercent - slot.xPercent, yPercent - slot.yPercent) < WORK_SLOT_EXCLUSION_RADIUS,
  );
  if (overlapsSlot) {
    return false;
  }
  return !occupiedPoints.some(
    (point) => Math.hypot(xPercent - point.xPercent, yPercent - point.yPercent) < CLONE_MIN_SPACING,
  );
}

const spiralGridCandidatesCache = new Map<SanctuaryMapId, readonly ForgeHandoffPoint[]>();

function getSpiralGridCandidates(mapConfig: TempleMapConfig): readonly ForgeHandoffPoint[] {
  const cached = spiralGridCandidatesCache.get(mapConfig.mapId);
  if (cached !== undefined) {
    return cached;
  }

  const cols = 11;
  const rows = 6;
  const minX = 14;
  const maxX = 86;
  const minY = 22;
  const maxY = 84;
  const centerX = mapConfig.centerShrine.xPercent;
  const centerY = mapConfig.centerShrine.yPercent;

  const candidates: Array<{
    readonly xPercent: number;
    readonly yPercent: number;
    readonly dist: number;
    readonly angle: number;
  }> = [];

  for (let row = 0; row < rows; row += 1) {
    const yPercent = Math.round((minY + (row / (rows - 1)) * (maxY - minY)) * 100) / 100;
    for (let col = 0; col < cols; col += 1) {
      const xPercent = Math.round((minX + (col / (cols - 1)) * (maxX - minX)) * 100) / 100;
      if (!isCourtyardTileClear(xPercent, yPercent, mapConfig)) {
        continue;
      }
      candidates.push({
        xPercent,
        yPercent,
        dist: Math.hypot(xPercent - centerX, yPercent - centerY),
        angle: Math.atan2(yPercent - centerY, xPercent - centerX),
      });
    }
  }

  candidates.sort(
    (left, right) =>
      left.dist - right.dist ||
      left.angle - right.angle ||
      left.yPercent - right.yPercent ||
      left.xPercent - right.xPercent,
  );

  const result = candidates.map(({ xPercent, yPercent }) => ({ xPercent, yPercent }));
  spiralGridCandidatesCache.set(mapConfig.mapId, result);
  return result;
}

function findFreeSpiralTile(
  mapConfig: TempleMapConfig,
  occupiedPoints: readonly ForgeHandoffPoint[],
): ForgeHandoffPoint {
  for (const candidate of getSpiralGridCandidates(mapConfig)) {
    if (
      !occupiedPoints.some(
        (point) =>
          Math.hypot(candidate.xPercent - point.xPercent, candidate.yPercent - point.yPercent) <
          CLONE_MIN_SPACING,
      )
    ) {
      return candidate;
    }
  }

  // Deterministic dense spiral fallback if > ~50 clones exhaust the 11x6 grid
  const centerX = mapConfig.centerShrine.xPercent;
  const centerY = mapConfig.centerShrine.yPercent;
  for (let step = 0; step < 120; step += 1) {
    const ringRadius = 18 + Math.floor(step / 12) * 5;
    const angle = -Math.PI / 2 + ((step % 12) / 12) * Math.PI * 2;
    const xPercent = clampScenePercent(centerX + Math.cos(angle) * ringRadius);
    const yPercent = clampScenePercent(centerY + Math.sin(angle) * ringRadius * 0.8);
    if (isCourtyardTileClear(xPercent, yPercent, mapConfig, occupiedPoints)) {
      return { xPercent, yPercent };
    }
  }

  return { xPercent: 50, yPercent: 88 };
}

function placeSoulOrbs(count: number, mapConfig: TempleMapConfig): readonly ForgeHandoffPoint[] {
  if (count <= 0) {
    return [];
  }

  const {
    xPercent: cx,
    yPercent: cy,
    orbRadiusXPercent: rx,
    orbRadiusYPercent: ry,
  } = mapConfig.centerShrine;
  const ring1Count = Math.min(count, FIRST_ORB_RING_CAPACITY);
  const ring2Count = Math.max(0, count - FIRST_ORB_RING_CAPACITY);
  const points: ForgeHandoffPoint[] = [];

  for (let index = 0; index < ring1Count; index += 1) {
    const angle = -Math.PI / 2 + (index / ring1Count) * Math.PI * 2;
    points.push({
      xPercent: clampScenePercent(cx + Math.cos(angle) * rx),
      yPercent: clampScenePercent(cy + Math.sin(angle) * ry),
    });
  }

  if (ring2Count > 0) {
    const halfStepOffset = Math.PI / Math.max(FIRST_ORB_RING_CAPACITY, ring2Count);
    for (let index = 0; index < ring2Count; index += 1) {
      const angle = -Math.PI / 2 + halfStepOffset + (index / ring2Count) * Math.PI * 2;
      points.push({
        xPercent: clampScenePercent(cx + Math.cos(angle) * rx * SECOND_ORB_RING_SCALE),
        yPercent: clampScenePercent(cy + Math.sin(angle) * ry * SECOND_ORB_RING_SCALE),
      });
    }
  }

  return points;
}

function parseTimestampMs(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function findLatestSession(
  sessions: readonly ForgeMemberSessionItem[],
): ForgeMemberSessionItem | null {
  if (sessions.length === 0) {
    return null;
  }

  let latest = sessions[0]!;
  let latestMs = parseTimestampMs(latest.updatedAt);

  for (let index = 1; index < sessions.length; index += 1) {
    const candidate = sessions[index]!;
    const candidateMs = parseTimestampMs(candidate.updatedAt);
    let isNewer = false;
    if (latestMs !== null && candidateMs !== null) {
      isNewer = candidateMs > latestMs;
    } else if (candidateMs !== null && latestMs === null) {
      isNewer = true;
    } else if (candidateMs === null && latestMs === null) {
      isNewer = candidate.updatedAt > latest.updatedAt;
    }
    if (isNewer) {
      latest = candidate;
      latestMs = candidateMs;
    }
  }

  return latest;
}

function hasConfigError(member: ForgeSceneMember): boolean {
  return (
    member.status === "misconfigured" ||
    Boolean(member.configError && member.configError.trim().length > 0)
  );
}

function hasMemberOrSessionStatus(
  member: ForgeSceneMember,
  targetStatuses: ReadonlySet<ForgeMemberActivityStatus>,
): boolean {
  return (
    targetStatuses.has(member.status) ||
    member.sessions.some((session) => targetStatuses.has(session.status))
  );
}

const WORKING_STATUSES = new Set<ForgeMemberActivityStatus>(["running", "starting"]);
const ATTENTION_STATUSES = new Set<ForgeMemberActivityStatus>([
  "awaiting_approval",
  "awaiting_input",
]);
const WAITING_STATUSES = new Set<ForgeMemberActivityStatus>(["waiting_subtask"]);

export function resolveMemberAuraHex(providerLabel: string, memberId: string): string {
  const normalized = providerLabel.trim().toLowerCase();
  if (normalized.includes("codex")) {
    return "#5CE0C8";
  }
  if (normalized.includes("claude")) {
    return "#F0A35C";
  }
  if (normalized.includes("antigravity") || /\bagy\b/.test(normalized)) {
    return "#B996F7";
  }

  const seed = `${normalized}\u0000${memberId}`;
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return FALLBACK_AURA_PALETTE[(hash >>> 0) % FALLBACK_AURA_PALETTE.length]!;
}

export function resolveSoulOrbIconIndex(variant: SoulOrbVariant): 0 | 1 | 2 {
  switch (variant) {
    case "attention":
      return 0;
    case "waiting":
      return 1;
    case "error":
      return 2;
  }
}

export function resolveMemberErrorDismissKey(member: ForgeSceneMember): string | null {
  if (hasMemberOrSessionStatus(member, WORKING_STATUSES)) {
    return null;
  }

  if (hasConfigError(member)) {
    return `misconfigured:${member.id}:${(member.configError ?? "").trim()}`;
  }

  if (
    isForgeSessionActive(member.status) ||
    member.sessions.some((session) => isForgeSessionActive(session.status))
  ) {
    return null;
  }

  const latestSession = findLatestSession(member.sessions);
  const isError =
    member.status === "error" || (member.status === "idle" && latestSession?.status === "error");
  if (!isError) {
    return null;
  }

  const latestErrorSession =
    findLatestSession(member.sessions.filter((session) => session.status === "error")) ??
    latestSession;
  if (!latestErrorSession) {
    return `error:${member.id}:status-only`;
  }
  return `error:${member.id}:${latestErrorSession.id}:${latestErrorSession.updatedAt}`;
}

export function resolveTargetVisualState(
  member: ForgeSceneMember,
  nowMs: number,
  dismissedErrorKeys: ReadonlySet<string>,
): {
  readonly state: "ACTIVE" | "SOUL_ORB" | "DORMANT";
  readonly orbVariant: SoulOrbVariant | null;
  readonly hasAttentionBadge: boolean;
  readonly expiresAtMs: number | null;
} {
  if (member.archivedAt != null) {
    return { state: "DORMANT", orbVariant: null, hasAttentionBadge: false, expiresAtMs: null };
  }

  if (hasMemberOrSessionStatus(member, WORKING_STATUSES)) {
    return {
      state: "ACTIVE",
      orbVariant: null,
      hasAttentionBadge: hasMemberOrSessionStatus(member, ATTENTION_STATUSES),
      expiresAtMs: null,
    };
  }

  if (hasConfigError(member)) {
    const dismissKey = resolveMemberErrorDismissKey(member);
    if (dismissKey !== null && dismissedErrorKeys.has(dismissKey)) {
      return { state: "DORMANT", orbVariant: null, hasAttentionBadge: false, expiresAtMs: null };
    }
    return { state: "SOUL_ORB", orbVariant: "error", hasAttentionBadge: false, expiresAtMs: null };
  }

  if (hasMemberOrSessionStatus(member, ATTENTION_STATUSES)) {
    return {
      state: "SOUL_ORB",
      orbVariant: "attention",
      hasAttentionBadge: false,
      expiresAtMs: null,
    };
  }

  if (hasMemberOrSessionStatus(member, WAITING_STATUSES)) {
    return {
      state: "SOUL_ORB",
      orbVariant: "waiting",
      hasAttentionBadge: false,
      expiresAtMs: null,
    };
  }

  const latestSession = findLatestSession(member.sessions);
  const terminalStatus =
    member.status === "idle" && latestSession ? latestSession.status : member.status;

  if (terminalStatus === "error") {
    const dismissKey = resolveMemberErrorDismissKey(member);
    if (dismissKey !== null && dismissedErrorKeys.has(dismissKey)) {
      return { state: "DORMANT", orbVariant: null, hasAttentionBadge: false, expiresAtMs: null };
    }
    return { state: "SOUL_ORB", orbVariant: "error", hasAttentionBadge: false, expiresAtMs: null };
  }

  if (terminalStatus === "completed") {
    const completedSession =
      findLatestSession(member.sessions.filter((session) => session.status === "completed")) ??
      latestSession;
    const completedAtMs = parseTimestampMs(completedSession?.updatedAt);
    if (completedAtMs === null || !Number.isFinite(nowMs)) {
      return { state: "DORMANT", orbVariant: null, hasAttentionBadge: false, expiresAtMs: null };
    }
    const rawRemainingMs = completedAtMs + COMPLETED_GRACE_PERIOD_MS - nowMs;
    if (!Number.isFinite(rawRemainingMs) || rawRemainingMs <= 0) {
      return { state: "DORMANT", orbVariant: null, hasAttentionBadge: false, expiresAtMs: null };
    }
    const clampedRemainingMs = Math.min(COMPLETED_GRACE_PERIOD_MS, rawRemainingMs);
    return {
      state: "ACTIVE",
      orbVariant: null,
      hasAttentionBadge: false,
      expiresAtMs: nowMs + clampedRemainingMs,
    };
  }

  return { state: "DORMANT", orbVariant: null, hasAttentionBadge: false, expiresAtMs: null };
}

function resolveSummonFrame(elapsedMs: number): 0 | 1 | 2 | 3 | 4 {
  const step = Math.min(4, Math.max(0, Math.floor((elapsedMs / SUMMONING_DURATION_MS) * 5)));
  return step as 0 | 1 | 2 | 3 | 4;
}

function resolveDismissFrame(elapsedMs: number): 0 | 1 | 2 | 3 | 4 {
  const step = Math.min(4, Math.max(0, Math.floor((elapsedMs / DISMISSING_DURATION_MS) * 5)));
  return (4 - step) as 0 | 1 | 2 | 3 | 4;
}

interface PendingTransition {
  readonly member: ForgeSceneMember;
  readonly visualState: AgentVisualState;
  readonly orbVariant: SoulOrbVariant | null;
  readonly hasAttentionBadge: boolean;
  readonly auraHex: string;
  readonly transitionFrame: 0 | 1 | 2 | 3 | 4 | null;
  readonly transitionStartedAtMs: number | null;
  readonly prevEntity: SummonEntityLayout | null;
}

interface EntityPlacement {
  readonly xPercent: number;
  readonly yPercent: number;
  readonly slotId: string | null;
  readonly isClone: boolean;
}

function toSlotPlacement(slot: TempleWorkSlotConfig): EntityPlacement {
  return {
    xPercent: slot.xPercent,
    yPercent: slot.yPercent,
    slotId: slot.id,
    isClone: false,
  };
}

function resolveMemberTransition(input: {
  readonly member: ForgeSceneMember;
  readonly prevEntity: SummonEntityLayout | null;
  readonly target: ReturnType<typeof resolveTargetVisualState>;
  readonly nowMs: number;
  readonly isInitialLoad: boolean;
  readonly reducedMotion: boolean;
}): PendingTransition | null {
  const { member, prevEntity, target, nowMs, isInitialLoad, reducedMotion } = input;
  const auraHex = resolveMemberAuraHex(member.providerLabel, member.id);

  if (target.state === "ACTIVE") {
    if (isInitialLoad || reducedMotion || prevEntity?.visualState === "ACTIVE") {
      return {
        member,
        visualState: "ACTIVE",
        orbVariant: null,
        hasAttentionBadge: target.hasAttentionBadge,
        auraHex,
        transitionFrame: null,
        transitionStartedAtMs: null,
        prevEntity,
      };
    }
    if (prevEntity?.visualState === "SUMMONING") {
      const startedAt = prevEntity.transitionStartedAtMs ?? nowMs;
      const elapsed = Math.max(0, nowMs - startedAt);
      if (elapsed >= SUMMONING_DURATION_MS) {
        return {
          member,
          visualState: "ACTIVE",
          orbVariant: null,
          hasAttentionBadge: target.hasAttentionBadge,
          auraHex,
          transitionFrame: null,
          transitionStartedAtMs: null,
          prevEntity,
        };
      }
      return {
        member,
        visualState: "SUMMONING",
        orbVariant: null,
        hasAttentionBadge: target.hasAttentionBadge,
        auraHex,
        transitionFrame: resolveSummonFrame(elapsed),
        transitionStartedAtMs: startedAt,
        prevEntity,
      };
    }
    return {
      member,
      visualState: "SUMMONING",
      orbVariant: null,
      hasAttentionBadge: target.hasAttentionBadge,
      auraHex,
      transitionFrame: 0,
      transitionStartedAtMs: nowMs,
      prevEntity,
    };
  }

  if (target.state === "SOUL_ORB") {
    return {
      member,
      visualState: "SOUL_ORB",
      orbVariant: target.orbVariant,
      hasAttentionBadge: false,
      auraHex,
      transitionFrame: null,
      transitionStartedAtMs: null,
      prevEntity,
    };
  }

  // Target is DORMANT: run DISMISSING if leaving a visible courtyard state with motion enabled
  if (isInitialLoad || reducedMotion || prevEntity === null) {
    return null;
  }
  if (prevEntity.visualState === "DISMISSING") {
    const startedAt = prevEntity.transitionStartedAtMs ?? nowMs;
    const elapsed = Math.max(0, nowMs - startedAt);
    if (elapsed >= DISMISSING_DURATION_MS) {
      return null;
    }
    return {
      member,
      visualState: "DISMISSING",
      orbVariant: null,
      hasAttentionBadge: false,
      auraHex,
      transitionFrame: resolveDismissFrame(elapsed),
      transitionStartedAtMs: startedAt,
      prevEntity,
    };
  }
  return {
    member,
    visualState: "DISMISSING",
    orbVariant: null,
    hasAttentionBadge: false,
    auraHex,
    transitionFrame: 4,
    transitionStartedAtMs: nowMs,
    prevEntity,
  };
}

function assignCourtyardPlacements(
  activePending: readonly PendingTransition[],
  placementByMemberId: Map<string, EntityPlacement>,
  mapConfig: TempleMapConfig,
): void {
  const slotById = new Map<string, TempleWorkSlotConfig>(
    mapConfig.workSlots.map((slot) => [slot.id, slot]),
  );
  const usedSlotIds = new Set<string>();
  const usedClonePoints: ForgeHandoffPoint[] = [];
  const newlyEntering: PendingTransition[] = [];
  const reprojectingClones: PendingTransition[] = [];

  // Phase 1: Preserve existing WorkSlot and non-colliding Clone occupants so active bots never shuffle mid-work
  for (const item of activePending) {
    const prev = item.prevEntity;
    const prevWasCourtyard =
      prev !== null && (prev.visualState === "ACTIVE" || prev.visualState === "SUMMONING");
    if (prevWasCourtyard && prev.slotId !== null && !usedSlotIds.has(prev.slotId)) {
      const existingSlot = slotById.get(prev.slotId);
      if (existingSlot) {
        usedSlotIds.add(existingSlot.id);
        placementByMemberId.set(item.member.id, toSlotPlacement(existingSlot));
        continue;
      }
    }
    if (prevWasCourtyard && prev.isClone) {
      if (isCourtyardTileClear(prev.xPercent, prev.yPercent, mapConfig, usedClonePoints)) {
        const point = { xPercent: prev.xPercent, yPercent: prev.yPercent };
        usedClonePoints.push(point);
        placementByMemberId.set(item.member.id, { ...point, slotId: null, isClone: true });
      } else {
        reprojectingClones.push(item);
      }
      continue;
    }
    newlyEntering.push(item);
  }

  // Re-project clones whose previous coordinates collide with a newly selected theme map
  for (const item of reprojectingClones) {
    const clonePoint = findFreeSpiralTile(mapConfig, usedClonePoints);
    usedClonePoints.push(clonePoint);
    placementByMemberId.set(item.member.id, { ...clonePoint, slotId: null, isClone: true });
  }

  // Phase 2: Newly summoned bots take preferred-role free slots first, then any free slot, then spiral clones
  const needsFallbackSlot: PendingTransition[] = [];
  for (const item of newlyEntering) {
    const preferredRole = FORGE_SPRITE_CATALOG[item.member.spriteId].preferredRole;
    const roleSlot = mapConfig.workSlots.find(
      (slot) => slot.role === preferredRole && !usedSlotIds.has(slot.id),
    );
    if (roleSlot) {
      usedSlotIds.add(roleSlot.id);
      placementByMemberId.set(item.member.id, toSlotPlacement(roleSlot));
    } else {
      needsFallbackSlot.push(item);
    }
  }

  for (const item of needsFallbackSlot) {
    const freeSlot = mapConfig.workSlots.find((slot) => !usedSlotIds.has(slot.id));
    if (freeSlot) {
      usedSlotIds.add(freeSlot.id);
      placementByMemberId.set(item.member.id, toSlotPlacement(freeSlot));
    } else {
      const clonePoint = findFreeSpiralTile(mapConfig, usedClonePoints);
      usedClonePoints.push(clonePoint);
      placementByMemberId.set(item.member.id, { ...clonePoint, slotId: null, isClone: true });
    }
  }
}

export function reconcileSummonLayout(input: {
  readonly members: readonly ForgeSceneMember[];
  readonly previous: SummonLayoutSnapshot | null;
  readonly nowMs: number;
  readonly reducedMotion: boolean;
  readonly dismissedErrorKeys: ReadonlySet<string>;
  readonly mapConfig?: TempleMapConfig;
}): SummonLayoutSnapshot {
  const mapConfig = input.mapConfig ?? TEMPLE_MAP_CONFIG;
  const visibleMembers = input.members.filter((member) => member.archivedAt == null);
  const prevById = new Map<string, SummonEntityLayout>();
  if (input.previous !== null) {
    for (const entity of input.previous.entities) {
      prevById.set(entity.member.id, entity);
    }
  }

  const isInitialLoad = input.previous === null;
  const dormant: ForgeSceneMember[] = [];
  const pendingEntities: PendingTransition[] = [];
  let nextExpiryMs: number | null = null;

  for (const member of visibleMembers) {
    const target = resolveTargetVisualState(member, input.nowMs, input.dismissedErrorKeys);
    if (
      target.state === "ACTIVE" &&
      target.expiresAtMs !== null &&
      Number.isFinite(target.expiresAtMs)
    ) {
      nextExpiryMs =
        nextExpiryMs === null ? target.expiresAtMs : Math.min(nextExpiryMs, target.expiresAtMs);
    }

    const pending = resolveMemberTransition({
      member,
      prevEntity: prevById.get(member.id) ?? null,
      target,
      nowMs: input.nowMs,
      isInitialLoad,
      reducedMotion: input.reducedMotion,
    });
    if (pending === null) {
      dormant.push(member);
    } else {
      pendingEntities.push(pending);
    }
  }

  const placementByMemberId = new Map<string, EntityPlacement>();
  assignCourtyardPlacements(
    pendingEntities.filter(
      (item) => item.visualState === "ACTIVE" || item.visualState === "SUMMONING",
    ),
    placementByMemberId,
    mapConfig,
  );

  const orbPending = pendingEntities.filter((item) => item.visualState === "SOUL_ORB");
  const orbPositions = placeSoulOrbs(orbPending.length, mapConfig);
  orbPending.forEach((item, index) => {
    placementByMemberId.set(item.member.id, {
      ...orbPositions[index]!,
      slotId: null,
      isClone: false,
    });
  });

  const entities: SummonEntityLayout[] = pendingEntities.map((item) => {
    if (item.visualState === "DISMISSING") {
      return {
        member: item.member,
        visualState: "DISMISSING",
        xPercent: item.prevEntity?.xPercent ?? mapConfig.centerShrine.xPercent,
        yPercent: item.prevEntity?.yPercent ?? mapConfig.centerShrine.yPercent,
        slotId: null,
        isClone: false,
        orbVariant: null,
        hasAttentionBadge: false,
        auraHex: item.auraHex,
        transitionFrame: item.transitionFrame,
        transitionStartedAtMs: item.transitionStartedAtMs,
      };
    }

    const placement = placementByMemberId.get(item.member.id)!;
    return {
      member: item.member,
      visualState: item.visualState,
      xPercent: placement.xPercent,
      yPercent: placement.yPercent,
      slotId: placement.slotId,
      isClone: placement.isClone,
      orbVariant: item.orbVariant,
      hasAttentionBadge: item.hasAttentionBadge,
      auraHex: item.auraHex,
      transitionFrame: item.transitionFrame,
      transitionStartedAtMs: item.transitionStartedAtMs,
    };
  });

  const hasActiveTransitions = entities.some(
    (entity) => entity.visualState === "SUMMONING" || entity.visualState === "DISMISSING",
  );

  return {
    mapId: mapConfig.mapId,
    entities,
    dormant,
    nextExpiryMs,
    hasActiveTransitions,
  };
}

export function isForgeSessionActive(status: ForgeMemberActivityStatus): boolean {
  return ACTIVE_STATUS_PRIORITY.includes(status);
}

export function resolveAggregatedMemberStatus(
  sessions: readonly ForgeMemberSessionItem[],
  configError?: string | null,
): ForgeMemberActivityStatus {
  if (configError && configError.trim().length > 0) {
    return "misconfigured";
  }
  if (sessions.length === 0) {
    return "idle";
  }

  for (const status of ACTIVE_STATUS_PRIORITY) {
    if (sessions.some((session) => session.status === status)) {
      return status;
    }
  }

  return findLatestSession(sessions)?.status ?? "idle";
}

export function resolveSceneSpriteFrame(
  status: ForgeMemberActivityStatus,
  tick: number,
  reducedMotion: boolean,
): 0 | 1 | 2 | 3 {
  if (status === "starting") {
    return 3;
  }
  if (reducedMotion) {
    return 0;
  }
  if (status === "running") {
    return tick % 2 === 0 ? 1 : 2;
  }
  return 0;
}

export function resolveStatusIconIndex(status: ForgeMemberActivityStatus): number {
  switch (status) {
    case "idle":
      return 0;
    case "starting":
      return 1;
    case "running":
      return 2;
    case "awaiting_approval":
      return 3;
    case "awaiting_input":
      return 4;
    case "waiting_subtask":
      return 5;
    case "completed":
      return 6;
    case "error":
    case "interrupted":
    case "stopped":
    case "misconfigured":
      return 7;
  }
}

function pickLatestUnseenLiveHandoff(
  handoffs: readonly ForgeSceneHandoff[],
  seenHandoffIds: ReadonlySet<string>,
): ForgeSceneHandoff | null {
  const unseenLive = handoffs
    .filter((handoff) => handoff.live === true && !seenHandoffIds.has(handoff.id))
    .toSorted((left, right) => right.sequence - left.sequence);

  return unseenLive[0] ?? null;
}

function findVisibleHandoffPoint(
  memberId: string | null,
  entities: readonly SummonEntityLayout[],
): ForgeHandoffPoint | null {
  if (memberId === null) {
    return null;
  }
  const entity = entities.find(
    (item) =>
      item.member.id === memberId &&
      item.visualState !== "DORMANT" &&
      item.visualState !== "DISMISSING",
  );
  if (!entity) {
    return null;
  }
  return { xPercent: entity.xPercent, yPercent: entity.yPercent };
}

export function resolveActiveHandoffCue(
  handoffs: readonly ForgeSceneHandoff[],
  seenHandoffIds: ReadonlySet<string>,
  entities: readonly SummonEntityLayout[],
  reducedMotion: boolean,
): ForgeActiveHandoffCue | null {
  const latest = pickLatestUnseenLiveHandoff(handoffs, seenHandoffIds);
  if (!latest) {
    return null;
  }

  const fromPoint = findVisibleHandoffPoint(latest.sourceMemberId, entities);
  const toPoint = findVisibleHandoffPoint(latest.targetMemberId, entities);

  if (fromPoint === null || toPoint === null) {
    return {
      handoff: latest,
      mode: "feed-only",
      fromPoint,
      toPoint,
    };
  }

  return {
    handoff: latest,
    mode: reducedMotion ? "static" : "scroll",
    fromPoint,
    toPoint,
  };
}

// oxlint-disable t3code/no-untranslated-copy -- user-authored sample fixture names and goals stay verbatim across UI locales
export function createForgeDemoFixtures(): {
  readonly members: readonly ForgeSceneMember[];
  readonly handoffs: readonly ForgeSceneHandoff[];
} {
  const members: readonly ForgeSceneMember[] = [
    {
      id: "demo-iron-codex",
      name: "Thiên Mệnh Nhân · Codex",
      roleLabel: "Rà soát & thiết kế",
      instructions: "Kiểm tra diff, hợp đồng RPC và edge case trước khi bàn giao.",
      spriteId: "iron",
      providerLabel: "Codex",
      modelLabel: "gpt-5.4",
      status: "running",
      activeSessionCount: 1,
      sessions: [
        {
          id: "assign-demo-1",
          threadId: "thread-demo-codex",
          title: "Soát kế hoạch Cổ Tự",
          goal: "Rà soát bố cục sân Cổ Tự 16:9 và chuyển brief sang bot triển khai.",
          status: "running",
          updatedAt: "2026-11-30T01:40:00.000Z",
          hasDiff: true,
        },
      ],
    },
    {
      id: "demo-copper-claude",
      name: "Đạo Sĩ · Claude",
      roleLabel: "Triển khai tính năng",
      instructions: "Viết mã sạch theo TDD và cập nhật đầy đủ chuỗi tiếng Việt/English.",
      spriteId: "copper",
      providerLabel: "Claude",
      modelLabel: "claude-sonnet-4-6",
      status: "awaiting_approval",
      activeSessionCount: 1,
      sessions: [
        {
          id: "assign-demo-2",
          threadId: "thread-demo-claude",
          title: "Dựng thành phần ForgeScene",
          goal: "Hoàn thiện sân Cổ Tự 16:9 và hiệu ứng triệu hồi.",
          status: "awaiting_approval",
          updatedAt: "2026-11-30T01:42:00.000Z",
          hasDiff: true,
          pendingActionLabel: "Chạy kiểm thử browser",
        },
      ],
    },
    {
      id: "demo-crystal-agy",
      name: "Luyện Đan Sư · AGY",
      roleLabel: "Chạy kiểm thử & nghiệm thu",
      instructions: "Kiểm tra trạng thái hồi phục, phím tắt và tương phản giao diện.",
      spriteId: "crystal",
      providerLabel: "Antigravity (agy)",
      modelLabel: "gemini-3-pro",
      status: "idle",
      activeSessionCount: 0,
      sessions: [],
    },
  ];

  const handoffs: readonly ForgeSceneHandoff[] = [
    {
      id: "handoff-demo-1",
      sequence: 1,
      sourceMemberId: "demo-iron-codex",
      targetMemberId: "demo-copper-claude",
      sourceLabel: "Thiên Mệnh Nhân · Codex",
      targetLabel: "Đạo Sĩ · Claude",
      sourceThreadId: "thread-demo-codex",
      targetThreadId: "thread-demo-claude",
      goalSummary: "Chuyển đặc tả sân Cổ Tự sang bước triển khai",
      status: "completed",
      createdAt: "2026-11-30T01:41:00.000Z",
      live: false,
    },
  ];

  return { members, handoffs };
}
