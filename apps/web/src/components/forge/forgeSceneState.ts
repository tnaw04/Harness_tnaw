export type ForgeSpriteId = "iron" | "copper" | "crystal";

export type ForgeStationKind = "anvil" | "scribe" | "crystal" | "alcove";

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

export interface ForgeStationSlot {
  readonly id: string;
  readonly kind: ForgeStationKind;
  readonly tileCol: number;
  readonly tileRow: number;
  readonly propCol: number;
  readonly propRow: number;
  /** Center X in percentage of the 20x12 room grid */
  readonly leftPercent: number;
  /** Center Y in percentage of the 20x12 room grid */
  readonly topPercent: number;
}

export interface PlacedForgeMember {
  readonly member: ForgeSceneMember;
  readonly station: ForgeStationSlot;
}

export interface ForgeStationLayout {
  readonly placed: readonly PlacedForgeMember[];
  readonly overflow: readonly ForgeSceneMember[];
}

export interface ForgeActiveHandoffCue {
  readonly handoff: ForgeSceneHandoff;
  readonly mode: "scroll" | "static" | "feed-only";
  readonly fromStation: ForgeStationSlot | null;
  readonly toStation: ForgeStationSlot | null;
}

export const FORGE_ROOM_TILE_COLS = 20;
export const FORGE_ROOM_TILE_ROWS = 12;
export const FORGE_TILE_SIZE = 16;
const FORGE_STATION_SLOTS: readonly ForgeStationSlot[] = [
  {
    id: "station-anvil",
    kind: "anvil",
    tileCol: 4,
    tileRow: 6,
    propCol: 5,
    propRow: 7,
    leftPercent: 22.5,
    topPercent: 58,
  },
  {
    id: "station-scribe",
    kind: "scribe",
    tileCol: 14,
    tileRow: 5,
    propCol: 14,
    propRow: 6,
    leftPercent: 72.5,
    topPercent: 48,
  },
  {
    id: "station-crystal",
    kind: "crystal",
    tileCol: 15,
    tileRow: 9,
    propCol: 16,
    propRow: 9,
    leftPercent: 75,
    topPercent: 80,
  },
  {
    id: "station-alcove-west",
    kind: "alcove",
    tileCol: 3,
    tileRow: 9,
    propCol: 2,
    propRow: 9,
    leftPercent: 18,
    topPercent: 82,
  },
  {
    id: "station-alcove-center",
    kind: "alcove",
    tileCol: 9,
    tileRow: 8,
    propCol: 9,
    propRow: 9,
    leftPercent: 48,
    topPercent: 76,
  },
  {
    id: "station-alcove-north",
    kind: "alcove",
    tileCol: 9,
    tileRow: 5,
    propCol: 10,
    propRow: 5,
    leftPercent: 48,
    topPercent: 46,
  },
] as const;

export const MAX_VISIBLE_FORGE_STATIONS = FORGE_STATION_SLOTS.length;

export const FORGE_SPRITE_CATALOG: Readonly<
  Record<
    ForgeSpriteId,
    {
      readonly id: ForgeSpriteId;
      readonly preferredStation: ForgeStationKind;
      readonly accentHex: string;
      readonly suggestedCli: string;
    }
  >
> = {
  iron: {
    id: "iron",
    preferredStation: "anvil",
    accentHex: "#74D6D0",
    suggestedCli: "Codex",
  },
  copper: {
    id: "copper",
    preferredStation: "scribe",
    accentHex: "#DE975F",
    suggestedCli: "Claude",
  },
  crystal: {
    id: "crystal",
    preferredStation: "crystal",
    accentHex: "#C6A2F4",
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

  let latest = sessions[0]!;
  for (let index = 1; index < sessions.length; index += 1) {
    const candidate = sessions[index]!;
    if (candidate.updatedAt > latest.updatedAt) {
      latest = candidate;
    }
  }
  return latest.status;
}

export function assignMembersToStations(
  members: readonly ForgeSceneMember[],
  maxVisible: number = MAX_VISIBLE_FORGE_STATIONS,
): ForgeStationLayout {
  const activeMembers = members.filter((member) => member.archivedAt == null);
  const slotCapacity = Math.min(maxVisible, FORGE_STATION_SLOTS.length);
  const availableSlots = FORGE_STATION_SLOTS.slice(0, slotCapacity);
  const assignedBySlot = new Map<string, ForgeSceneMember>();
  const unplacedVisible: ForgeSceneMember[] = [];

  for (const member of activeMembers) {
    if (assignedBySlot.size + unplacedVisible.length >= slotCapacity) {
      break;
    }
    const preferredKind = FORGE_SPRITE_CATALOG[member.spriteId].preferredStation;
    const preferredSlot = availableSlots.find(
      (slot) => slot.kind === preferredKind && !assignedBySlot.has(slot.id),
    );
    if (preferredSlot) {
      assignedBySlot.set(preferredSlot.id, member);
    } else {
      unplacedVisible.push(member);
    }
  }

  for (const member of unplacedVisible) {
    const freeSlot = availableSlots.find((slot) => !assignedBySlot.has(slot.id));
    if (freeSlot) {
      assignedBySlot.set(freeSlot.id, member);
    }
  }

  const placedIds = new Set<string>();
  const placed: PlacedForgeMember[] = [];
  for (const slot of availableSlots) {
    const member = assignedBySlot.get(slot.id);
    if (member) {
      placed.push({ member, station: slot });
      placedIds.add(member.id);
    }
  }

  const overflow = activeMembers.filter((member) => !placedIds.has(member.id));
  return { placed, overflow };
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

export function resolveActiveHandoffCue(
  handoffs: readonly ForgeSceneHandoff[],
  seenHandoffIds: ReadonlySet<string>,
  placed: readonly PlacedForgeMember[],
  reducedMotion: boolean,
): ForgeActiveHandoffCue | null {
  const unseenLive = handoffs
    .filter((handoff) => handoff.live === true && !seenHandoffIds.has(handoff.id))
    .toSorted((left, right) => right.sequence - left.sequence);

  const latest = unseenLive[0];
  if (!latest) {
    return null;
  }

  const fromStation =
    latest.sourceMemberId === null
      ? null
      : (placed.find((item) => item.member.id === latest.sourceMemberId)?.station ?? null);
  const toStation =
    latest.targetMemberId === null
      ? null
      : (placed.find((item) => item.member.id === latest.targetMemberId)?.station ?? null);

  if (fromStation === null || toStation === null) {
    return {
      handoff: latest,
      mode: "feed-only",
      fromStation,
      toStation,
    };
  }

  return {
    handoff: latest,
    mode: reducedMotion ? "static" : "scroll",
    fromStation,
    toStation,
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
      name: "Codex sắt",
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
          title: "Soát kế hoạch Lò Rèn",
          goal: "Rà soát bố cục phòng pixel và chuyển brief sang bot triển khai.",
          status: "running",
          updatedAt: "2026-11-30T01:40:00.000Z",
          hasDiff: true,
        },
      ],
    },
    {
      id: "demo-copper-claude",
      name: "Claude đồng",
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
          goal: "Hoàn thiện canvas pixel và khung chi tiết phiên.",
          status: "awaiting_approval",
          updatedAt: "2026-11-30T01:42:00.000Z",
          hasDiff: true,
          pendingActionLabel: "Chạy kiểm thử browser",
        },
      ],
    },
    {
      id: "demo-crystal-agy",
      name: "AGY pha lê",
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
      sourceLabel: "Codex sắt",
      targetLabel: "Claude đồng",
      sourceThreadId: "thread-demo-codex",
      targetThreadId: "thread-demo-claude",
      goalSummary: "Chuyển đặc tả phòng Lò Rèn sang bước triển khai",
      status: "completed",
      createdAt: "2026-11-30T01:41:00.000Z",
      live: false,
    },
  ];

  return { members, handoffs };
}
