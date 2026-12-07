import { T, useGT } from "gt-react";
import {
  AlertTriangleIcon,
  EyeOffIcon,
  FolderOpenIcon,
  GitCompareArrowsIcon,
  ListIcon,
  MessageSquareIcon,
  PlayIcon,
  RefreshCwIcon,
  SettingsIcon,
  WorkflowIcon,
  SquareIcon,
  UsersIcon,
  Volume2Icon,
  VolumeXIcon,
  WifiOffIcon,
  WrenchIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { type SanctuaryThemeId, useSanctuaryTheme } from "../../hooks/useSanctuaryTheme";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { getSanctuaryTheme } from "./assets/pixelAssets";
import {
  ForgePixelSprite,
  ForgeScene,
  ForgeStatusPixelIcon,
  useForgeStatusLabel,
} from "./ForgeScene";
import { useSanctuaryCopy, useSanctuaryThemeOptionLabel } from "./sanctuaryThemeCopy";
import {
  loadDismissedErrorKeys,
  pruneDismissedErrorKeys,
  saveDismissedErrorKey,
} from "./forgeDismissedErrors";
import {
  FORGE_SPRITE_CATALOG,
  isForgeSessionActive,
  reconcileSummonLayout,
  resolveMemberAuraHex,
  resolveMemberErrorDismissKey,
  resolveTargetVisualState,
  type ForgeMemberSessionItem,
  type ForgeRoomSyncState,
  type ForgeSceneHandoff,
  type ForgeSceneMember,
  type SummonEntityLayout,
  type SummonLayoutSnapshot,
} from "./forgeSceneState";

export type ForgeViewMode = "room" | "list";

export interface ForgePageProps {
  readonly projectName: string | null;
  readonly projectScopeKey?: string;
  readonly projectSelectorSlot?: ReactNode;
  readonly members: readonly ForgeSceneMember[];
  readonly handoffs: readonly ForgeSceneHandoff[];
  readonly syncState?: ForgeRoomSyncState;
  readonly sanctuaryTheme?: SanctuaryThemeId;
  readonly onSanctuaryThemeChange?: (theme: SanctuaryThemeId) => void;
  readonly canPruneDismissedErrors?: boolean;
  readonly nowMs?: number;
  readonly initialSelectedMemberId?: string | null;
  readonly focusSession?: { readonly memberId: string; readonly sessionId: string };
  readonly initialViewMode?: ForgeViewMode;
  readonly initialReducedMotion?: boolean;
  readonly initialSoundEnabled?: boolean;
  readonly showWorkflowAction?: boolean;
  readonly workflowPanelSlot?: ReactNode;
  readonly topBarExtraSlot?: ReactNode;
  readonly onOpenProject?: () => void;
  readonly onOpenTeamConfig?: () => void;
  readonly onOpenWorkflows?: () => void;
  readonly onOpenSessions?: () => void;
  readonly onOpenSettings?: () => void;
  readonly onAssignMember?: (member: ForgeSceneMember) => void;
  readonly onStopSession?: (member: ForgeSceneMember, session: ForgeMemberSessionItem) => void;
  readonly onRetrySession?: (member: ForgeSceneMember, session: ForgeMemberSessionItem) => void;
  readonly onOpenThread?: (threadId: string, mode?: "chat" | "diff" | "approval") => void;
  readonly onFixMemberConnection?: (member: ForgeSceneMember) => void;
  readonly onSelectHandoff?: (handoff: ForgeSceneHandoff) => void;
  readonly onViewModeChange?: (mode: ForgeViewMode) => void;
  readonly onReducedMotionChange?: (reduced: boolean) => void;
  readonly onSoundEnabledChange?: (enabled: boolean) => void;
}

const MAX_TIMEOUT_MS = 2_147_483_647;

type ForgeRosterStage = "ACTIVE" | "CLONE" | "SOUL_ORB" | "DORMANT";

function resolveRosterStage(entity: SummonEntityLayout | undefined): ForgeRosterStage {
  if (!entity || entity.visualState === "DORMANT" || entity.visualState === "DISMISSING") {
    return "DORMANT";
  }
  if (entity.visualState === "SOUL_ORB") {
    return "SOUL_ORB";
  }
  return entity.isClone ? "CLONE" : "ACTIVE";
}

function useForgeRosterStageLabel(stage: ForgeRosterStage): string {
  const gt = useGT();
  switch (stage) {
    case "ACTIVE":
      return gt("Active", { $context: "Forge roster visual stage" });
    case "CLONE":
      return gt("Clone", { $context: "Forge roster visual stage" });
    case "SOUL_ORB":
      return gt("Soul orb", { $context: "Forge roster visual stage" });
    case "DORMANT":
      return gt("Dormant", { $context: "Forge roster visual stage" });
  }
}

interface RosterTrack {
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly members: readonly ForgeSceneMember[];
  readonly activeMembers: readonly ForgeSceneMember[];
  readonly dismissedErrorKeys: ReadonlySet<string>;
  readonly propNowMs: number | undefined;
  readonly resolvedNowMs: number;
  readonly snapshot: SummonLayoutSnapshot;
}

function resolveLiveNowMs(): number {
  return Date.now();
}

function areStringSetsEqual(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left === right) return true;
  if (left.size !== right.size) return false;
  for (const item of left) {
    if (!right.has(item)) return false;
  }
  return true;
}

function buildRosterTrack(input: {
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly members: readonly ForgeSceneMember[];
  readonly activeMembers: readonly ForgeSceneMember[];
  readonly dismissedErrorKeys: ReadonlySet<string>;
  readonly propNowMs: number | undefined;
}): RosterTrack {
  const resolvedNowMs = input.propNowMs ?? resolveLiveNowMs();
  return {
    sanctuaryTheme: input.sanctuaryTheme,
    members: input.members,
    activeMembers: input.activeMembers,
    dismissedErrorKeys: input.dismissedErrorKeys,
    propNowMs: input.propNowMs,
    resolvedNowMs,
    snapshot: reconcileSummonLayout({
      members: input.activeMembers,
      previous: null,
      nowMs: resolvedNowMs,
      reducedMotion: true,
      dismissedErrorKeys: input.dismissedErrorKeys,
      mapConfig: getSanctuaryTheme(input.sanctuaryTheme).mapConfig,
    }),
  };
}

function useIsNarrowForgeViewport(): boolean {
  const [narrow, setNarrow] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(width < 64rem)").matches,
  );

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes to viewport width breakpoint for responsive sheet layout
  useEffect(() => {
    const query = window.matchMedia("(width < 64rem)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => {
      query.removeEventListener("change", update);
    };
  }, []);

  return narrow;
}

function ForgeRosterItemButton({
  member,
  entity,
  isSelected,
  compact,
  sanctuaryTheme,
  onSelect,
}: {
  readonly member: ForgeSceneMember;
  readonly entity: SummonEntityLayout | undefined;
  readonly isSelected: boolean;
  readonly compact: boolean;
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly onSelect: (memberId: string, opener: HTMLElement | null) => void;
}) {
  const auraHex = resolveMemberAuraHex(member.providerLabel, member.id);
  const stage = resolveRosterStage(entity);
  const stageLabel = useForgeRosterStageLabel(stage);
  const statusLabel = useForgeStatusLabel(member.status);

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={`${member.name} · ${member.roleLabel} · ${stageLabel} · ${statusLabel}`}
      data-slot="forge-roster-item"
      data-member-id={member.id}
      data-visual-stage={stage}
      data-aura-hex={auraHex}
      onClick={(event) => onSelect(member.id, event.currentTarget)}
      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-forge-ember ${
        compact ? "min-w-44 max-w-56 shrink-0" : "w-full"
      } ${isSelected ? "bg-forge-surface-raised" : "bg-forge-bg hover:bg-forge-surface-deep"}`}
      style={{
        borderColor: isSelected ? "var(--color-forge-ember)" : auraHex,
        boxShadow: isSelected
          ? `0 0 0 1px var(--color-forge-ember), 0 0 8px ${auraHex}44`
          : undefined,
      }}
    >
      <span
        className="flex shrink-0 items-center justify-center rounded border bg-forge-surface p-0.5"
        style={{ borderColor: auraHex }}
      >
        <ForgePixelSprite
          spriteId={member.spriteId}
          frame={0}
          scale={1}
          sanctuaryTheme={sanctuaryTheme}
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-forge-ink">
          <span className="truncate">{member.name}</span>
          {member.activeSessionCount > 0 ? (
            <span className="shrink-0 rounded bg-forge-surface px-1 py-0.5 text-3xs font-semibold text-forge-ember">
              {member.activeSessionCount}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-2xs text-forge-ink-muted">{member.roleLabel}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-3xs font-medium">
          <ForgeStatusPixelIcon status={member.status} />
          <span
            className="shrink-0 rounded border px-1 py-px leading-none"
            style={{ borderColor: auraHex, color: auraHex }}
          >
            {stageLabel}
          </span>
          <span className="truncate text-forge-ink-subtle">{statusLabel}</span>
        </span>
      </span>
    </button>
  );
}

function ForgeRosterPanel({
  variant,
  members,
  selectedMemberId,
  entityByMemberId,
  sanctuaryTheme,
  onSelect,
}: {
  readonly variant: "sidebar" | "strip";
  readonly members: readonly ForgeSceneMember[];
  readonly selectedMemberId: string | null;
  readonly entityByMemberId: ReadonlyMap<string, SummonEntityLayout>;
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly onSelect: (memberId: string, opener: HTMLElement | null) => void;
}) {
  const gt = useGT();
  const compact = variant === "strip";

  return (
    <section
      aria-label={gt("Bot roster", { $context: "Accessible label for Forge bot roster region" })}
      data-slot="forge-roster-panel"
      data-layout={variant}
      className={
        compact
          ? "shrink-0 rounded-xl border border-forge-border bg-forge-surface p-2.5"
          : "max-h-[42%] shrink-0 overflow-y-auto border-b border-forge-border p-3"
      }
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-2xs font-semibold uppercase tracking-wide text-forge-ink-subtle">
          <T>Bot roster</T>
        </p>
        <Badge variant="secondary" size="sm">
          {members.length}
        </Badge>
      </div>
      <div className={compact ? "flex gap-2 overflow-x-auto pb-1" : "flex flex-col gap-1.5"}>
        {members.map((member) => (
          <ForgeRosterItemButton
            key={member.id}
            member={member}
            entity={entityByMemberId.get(member.id)}
            isSelected={member.id === selectedMemberId}
            compact={compact}
            sanctuaryTheme={sanctuaryTheme}
            onSelect={onSelect}
          />
        ))}
      </div>
    </section>
  );
}

function ForgeTeamListRow({
  member,
  isSelected,
  sanctuaryTheme,
  onSelect,
}: {
  readonly member: ForgeSceneMember;
  readonly isSelected: boolean;
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly onSelect: (memberId: string, opener: HTMLElement | null) => void;
}) {
  const gt = useGT();
  const statusLabel = useForgeStatusLabel(member.status);
  const archivedLabel = member.archivedAt == null ? null : gt("Archived");
  const accentHex = FORGE_SPRITE_CATALOG[member.spriteId].accentHex;
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={`${member.name} · ${member.roleLabel} · ${statusLabel}${archivedLabel ? ` · ${archivedLabel}` : ""}`}
      data-slot="forge-team-list-row"
      data-member-id={member.id}
      onClick={(event) => onSelect(member.id, event.currentTarget)}
      className="flex w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-forge-ember"
      style={{
        backgroundColor: isSelected
          ? "var(--color-forge-surface-raised)"
          : "var(--color-forge-surface)",
        borderColor: isSelected ? "var(--color-forge-ember)" : "var(--color-forge-border)",
      }}
    >
      <ForgePixelSprite
        spriteId={member.spriteId}
        frame={0}
        scale={1}
        sanctuaryTheme={sanctuaryTheme}
      />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-semibold text-forge-ink">
          <span className="truncate">{member.name}</span>
          {archivedLabel ? (
            <Badge variant="secondary" size="sm">
              {archivedLabel}
            </Badge>
          ) : null}
          {member.activeSessionCount > 0 ? (
            <span className="rounded bg-forge-bg px-1.5 py-0.5 text-2xs font-medium text-forge-ember">
              {member.activeSessionCount}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-xs text-forge-ink-muted">
          {member.roleLabel} · {member.providerLabel} ({member.modelLabel})
        </span>
      </span>
      <span
        className="flex shrink-0 items-center gap-1.5 text-xs font-medium"
        style={{ color: accentHex }}
      >
        <ForgeStatusPixelIcon status={member.status} />
        <span>{statusLabel}</span>
      </span>
    </button>
  );
}

function ForgeMemberDetailContent({
  member,
  selectedSessionId,
  onSelectSessionId,
  writeDisabled,
  sanctuaryTheme,
  canDismissFromShrine,
  onDismissFromShrine,
  onAssignMember,
  onStopSession,
  onRetrySession,
  onOpenThread,
  onFixMemberConnection,
}: {
  readonly member: ForgeSceneMember | null;
  readonly selectedSessionId: string | null;
  readonly onSelectSessionId: (sessionId: string) => void;
  readonly writeDisabled: boolean;
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly canDismissFromShrine: boolean;
  readonly onDismissFromShrine: ((member: ForgeSceneMember) => void) | undefined;
  readonly onAssignMember: ForgePageProps["onAssignMember"];
  readonly onStopSession: ForgePageProps["onStopSession"];
  readonly onRetrySession: ForgePageProps["onRetrySession"];
  readonly onOpenThread: ForgePageProps["onOpenThread"];
  readonly onFixMemberConnection: ForgePageProps["onFixMemberConnection"];
}) {
  const statusLabel = useForgeStatusLabel(member?.status ?? "idle");
  const copy = useSanctuaryCopy(sanctuaryTheme);

  if (!member) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-xs text-forge-ink-muted">
        <p className="font-medium text-forge-ink">{copy.selectBotPrompt}</p>
        <p>
          <T>Inspect active sessions, review approvals, or assign a new task directly.</T>
        </p>
      </div>
    );
  }

  const activeSession =
    member.sessions.find((session) => session.id === selectedSessionId) ??
    member.sessions[0] ??
    null;
  const isBusy = activeSession !== null && isForgeSessionActive(activeSession.status);
  const threadAvailable = activeSession?.threadAvailable !== false;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-forge-ink">
      <div className="flex items-start gap-3">
        <div className="rounded-lg border border-forge-border bg-forge-bg p-1.5">
          <ForgePixelSprite
            spriteId={member.spriteId}
            frame={0}
            scale={2}
            sanctuaryTheme={sanctuaryTheme}
          />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold text-forge-ink">{member.name}</h2>
          <p className="truncate text-xs text-forge-ink-muted">{member.roleLabel}</p>
          <p className="mt-1 truncate text-2xs text-forge-ink-subtle">
            {member.providerLabel} · {member.modelLabel}
          </p>
          <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-forge-ember">
            <ForgeStatusPixelIcon status={member.status} />
            <span>{statusLabel}</span>
          </div>
        </div>
      </div>

      {member.configError ? (
        <div className="rounded-lg border border-forge-danger/60 bg-forge-danger/10 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-forge-danger-ink">
            <AlertTriangleIcon className="size-3.5 shrink-0" />
            <span>
              <T>Connection or model unavailable</T>
            </span>
          </div>
          <p className="mt-1 text-forge-ink">{member.configError}</p>
          <div className="mt-2.5">
            <Button
              size="xs"
              variant="outline"
              disabled={writeDisabled}
              onClick={() => onFixMemberConnection?.(member)}
            >
              <WrenchIcon />
              <T>Fix connection</T>
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {onAssignMember && member.archivedAt == null ? (
          <Button
            size="sm"
            disabled={writeDisabled || Boolean(member.configError)}
            onClick={() => onAssignMember(member)}
          >
            <PlayIcon />
            <T>Assign task</T>
          </Button>
        ) : null}
        {activeSession && isBusy && threadAvailable && onStopSession ? (
          <Button
            size="sm"
            variant="destructive-outline"
            disabled={writeDisabled}
            onClick={() => onStopSession?.(member, activeSession)}
          >
            <SquareIcon />
            <T>Stop</T>
          </Button>
        ) : null}
        {activeSession && activeSession.retryable !== false && !isBusy && onRetrySession ? (
          <Button
            size="sm"
            variant="outline"
            disabled={writeDisabled}
            onClick={() => onRetrySession?.(member, activeSession)}
          >
            <RefreshCwIcon />
            <T>Retry</T>
          </Button>
        ) : null}
        {canDismissFromShrine && onDismissFromShrine ? (
          <Button size="sm" variant="outline" onClick={() => onDismissFromShrine(member)}>
            <EyeOffIcon />
            {copy.dismissErrorLabel}
          </Button>
        ) : null}
      </div>

      {member.instructions.trim().length > 0 ? (
        <div className="rounded-lg border border-forge-border bg-forge-bg p-3">
          <p className="text-2xs font-semibold uppercase tracking-wide text-forge-ink-subtle">
            <T>Role instructions</T>
          </p>
          <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-forge-ink">
            {member.instructions}
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <p className="text-2xs font-semibold uppercase tracking-wide text-forge-ink-subtle">
            <T>Selected session</T>
          </p>
          {member.sessions.length > 1 ? (
            <Badge variant="secondary" size="sm">
              {member.sessions.length}
            </Badge>
          ) : null}
        </div>

        {member.sessions.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            {member.sessions.map((session) => (
              <button
                key={session.id}
                type="button"
                aria-pressed={session.id === activeSession?.id}
                onClick={() => onSelectSessionId(session.id)}
                className="cursor-pointer rounded border px-2 py-1 text-2xs font-medium text-forge-ink"
                style={{
                  borderColor:
                    session.id === activeSession?.id
                      ? "var(--color-forge-ember)"
                      : "var(--color-forge-border)",
                  backgroundColor:
                    session.id === activeSession?.id
                      ? "var(--color-forge-surface-raised)"
                      : "var(--color-forge-bg)",
                }}
              >
                {session.title}
              </button>
            ))}
          </div>
        ) : null}

        {activeSession ? (
          <div className="flex flex-col gap-3 rounded-lg border border-forge-border bg-forge-bg p-3">
            <div>
              <p className="text-xs font-semibold text-forge-ink">{activeSession.title}</p>
              <p className="mt-1 whitespace-pre-wrap text-xs text-forge-ink-muted">
                {activeSession.goal}
              </p>
              {activeSession.errorMessage ? (
                <p className="mt-2 rounded bg-forge-danger/15 px-2 py-1 text-xs text-forge-danger-ink">
                  {activeSession.errorMessage}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {threadAvailable && onOpenThread && activeSession.status === "awaiting_approval" ? (
                <Button
                  size="xs"
                  variant="warning-outline"
                  onClick={() => onOpenThread?.(activeSession.threadId, "approval")}
                >
                  <T>Review request</T>
                </Button>
              ) : null}
              {threadAvailable && onOpenThread && activeSession.status === "awaiting_input" ? (
                <Button
                  size="xs"
                  variant="warning-outline"
                  onClick={() => onOpenThread?.(activeSession.threadId, "chat")}
                >
                  <T>Reply</T>
                </Button>
              ) : null}
              {threadAvailable && onOpenThread ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => onOpenThread?.(activeSession.threadId, "chat")}
                >
                  <MessageSquareIcon />
                  <T>Open session</T>
                </Button>
              ) : null}
              {threadAvailable && onOpenThread && activeSession.hasDiff ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => onOpenThread?.(activeSession.threadId, "diff")}
                >
                  <GitCompareArrowsIcon />
                  <T>Diff</T>
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-forge-border p-3 text-xs text-forge-ink-subtle">
            <T>No sessions assigned to this bot yet.</T>
          </p>
        )}
      </div>
    </div>
  );
}

export function ForgePage({
  projectName,
  projectScopeKey,
  projectSelectorSlot,
  members,
  handoffs,
  syncState = "ready",
  sanctuaryTheme,
  onSanctuaryThemeChange,
  canPruneDismissedErrors = true,
  nowMs,
  initialSelectedMemberId = null,
  focusSession,
  initialViewMode = "room",
  initialReducedMotion = false,
  initialSoundEnabled = false,
  showWorkflowAction = false,
  workflowPanelSlot,
  topBarExtraSlot,
  onOpenProject,
  onOpenTeamConfig,
  onOpenWorkflows,
  onOpenSessions,
  onOpenSettings,
  onAssignMember,
  onStopSession,
  onRetrySession,
  onOpenThread,
  onFixMemberConnection,
  onSelectHandoff,
  onViewModeChange,
  onReducedMotionChange,
  onSoundEnabledChange,
}: ForgePageProps) {
  const gt = useGT();
  const [storedTheme, setStoredTheme] = useSanctuaryTheme();
  const activeTheme = sanctuaryTheme ?? storedTheme;
  const copy = useSanctuaryCopy(activeTheme);
  const wukongOptionLabel = useSanctuaryThemeOptionLabel("wukong");
  const eldenOptionLabel = useSanctuaryThemeOptionLabel("elden");
  const isNarrow = useIsNarrowForgeViewport();
  const [selection, setSelection] = useState(() => ({
    memberId: initialSelectedMemberId ?? members[0]?.id ?? null,
    sessionId: null as string | null,
    handledFocus: null as string | null,
  }));
  const activeFocus = focusSession?.sessionId !== selection.handledFocus ? focusSession : undefined;
  const selectedMemberId = activeFocus?.memberId ?? selection.memberId;
  const selectedSessionId = activeFocus?.sessionId ?? selection.sessionId;
  const [viewMode, setViewMode] = useState<ForgeViewMode>(initialViewMode);
  const [reducedMotion, setReducedMotion] = useState<boolean>(initialReducedMotion);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(initialSoundEnabled);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);

  const projectScope = projectScopeKey ?? projectName ?? "default";
  const [dismissedState, setDismissedState] = useState<{
    readonly scope: string;
    readonly keys: ReadonlySet<string>;
  }>(() => ({
    scope: projectScope,
    keys: loadDismissedErrorKeys(projectScope),
  }));

  const loadedScopeKeys =
    dismissedState.scope === projectScope ? null : loadDismissedErrorKeys(projectScope);
  if (loadedScopeKeys !== null) {
    setDismissedState({
      scope: projectScope,
      keys: loadedScopeKeys,
    });
  }

  const [rosterTrack, setRosterTrack] = useState<RosterTrack>(() => {
    const initialActiveMembers = members.filter((member) => member.archivedAt == null);
    return buildRosterTrack({
      sanctuaryTheme: activeTheme,
      members,
      activeMembers: initialActiveMembers,
      dismissedErrorKeys: dismissedState.keys,
      propNowMs: nowMs,
    });
  });

  const activeMembers =
    rosterTrack.members === members
      ? rosterTrack.activeMembers
      : members.filter((member) => member.archivedAt == null);
  const listedMembers = [
    ...activeMembers,
    ...members.filter((member) => member.archivedAt != null && member.sessions.length > 0),
  ];
  const selectedMember =
    listedMembers.find((member) => member.id === selectedMemberId) ?? listedMembers[0] ?? null;
  const resolvedSelectedId = selectedMember?.id ?? null;

  const activeErrorKeyList: string[] = [];
  for (const member of activeMembers) {
    const key = resolveMemberErrorDismissKey(member);
    if (key !== null) {
      activeErrorKeyList.push(key);
    }
  }
  const activeErrorKeySignature = activeErrorKeyList.join("\u0000");
  const activeErrorKeySet = new Set(activeErrorKeyList);
  const canPruneDismissedKeys =
    syncState === "ready" && projectName !== null && canPruneDismissedErrors;

  const prunedScopeKeys =
    canPruneDismissedKeys && dismissedState.scope === projectScope
      ? new Set(Array.from(dismissedState.keys).filter((key) => activeErrorKeySet.has(key)))
      : null;
  const hasPrunedMismatch =
    prunedScopeKeys !== null && prunedScopeKeys.size !== dismissedState.keys.size;
  if (hasPrunedMismatch) {
    setDismissedState({ scope: projectScope, keys: prunedScopeKeys });
  }

  const dismissedErrorKeys =
    loadedScopeKeys ?? (hasPrunedMismatch ? prunedScopeKeys : dismissedState.keys);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- prunes stale dismissed-error keys from localStorage when live member errors resolve or advance
  useEffect(() => {
    if (!canPruneDismissedKeys) {
      return;
    }
    const activeKeys = new Set(
      activeErrorKeySignature.length > 0 ? activeErrorKeySignature.split("\u0000") : [],
    );
    pruneDismissedErrorKeys(projectScope, activeKeys);
  }, [activeErrorKeySignature, canPruneDismissedKeys, projectScope]);

  const rosterInputsChanged =
    rosterTrack.sanctuaryTheme !== activeTheme ||
    rosterTrack.members !== members ||
    !areStringSetsEqual(rosterTrack.dismissedErrorKeys, dismissedErrorKeys) ||
    !Object.is(rosterTrack.propNowMs, nowMs);

  if (rosterInputsChanged) {
    setRosterTrack((prev) =>
      buildRosterTrack({
        sanctuaryTheme: activeTheme,
        members,
        activeMembers:
          prev.members === members
            ? prev.activeMembers
            : members.filter((member) => member.archivedAt == null),
        dismissedErrorKeys,
        propNowMs: nowMs,
      }),
    );
  }

  const rosterSnapshot = rosterTrack.snapshot;
  const rosterNextExpiryMs = rosterSnapshot.nextExpiryMs;
  const effectiveNowMs = nowMs ?? rosterTrack.resolvedNowMs;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps Bot roster stage synchronized when a live completed grace period expires
  useEffect(() => {
    if (nowMs !== undefined || rosterNextExpiryMs === null) {
      return;
    }
    const delayMs = Math.max(0, rosterNextExpiryMs - resolveLiveNowMs()) + 16;
    const timer = window.setTimeout(
      () => {
        setRosterTrack((prev) =>
          buildRosterTrack({
            sanctuaryTheme: prev.sanctuaryTheme,
            members: prev.members,
            activeMembers: prev.activeMembers,
            dismissedErrorKeys: prev.dismissedErrorKeys,
            propNowMs: undefined,
          }),
        );
      },
      Math.min(delayMs, MAX_TIMEOUT_MS),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [nowMs, rosterNextExpiryMs]);

  const entityByMemberId = new Map<string, SummonEntityLayout>(
    rosterSnapshot.entities.map((entity) => [entity.member.id, entity]),
  );

  const selectedVisualTarget =
    selectedMember === null
      ? null
      : resolveTargetVisualState(selectedMember, effectiveNowMs, dismissedErrorKeys);
  const canDismissSelectedFromShrine =
    selectedMember !== null &&
    selectedVisualTarget?.state === "SOUL_ORB" &&
    selectedVisualTarget.orbVariant === "error" &&
    resolveMemberErrorDismissKey(selectedMember) !== null;

  function handleDismissFromShrine(member: ForgeSceneMember) {
    const key = resolveMemberErrorDismissKey(member);
    if (key === null) {
      return;
    }
    const nextKeys = saveDismissedErrorKey(projectScope, key);
    setDismissedState((prev) => {
      const merged = new Set<string>(prev.scope === projectScope ? prev.keys : []);
      for (const item of nextKeys) {
        merged.add(item);
      }
      merged.add(key);
      return { scope: projectScope, keys: merged };
    });
  }

  const writeDisabled = syncState !== "ready";
  const emptyMode: "no_project" | "no_team" | null =
    projectName === null
      ? syncState === "syncing"
        ? null
        : "no_project"
      : activeMembers.length === 0
        ? "no_team"
        : null;

  function handleSelectMember(memberId: string, opener?: HTMLElement | null) {
    setSelection({ memberId, sessionId: null, handledFocus: focusSession?.sessionId ?? null });
    if (opener) {
      openerRef.current = opener;
    }
    if (isNarrow) {
      setDrawerOpen(true);
    }
  }

  function selectSession(sessionId: string | null) {
    setSelection({
      memberId: resolvedSelectedId,
      sessionId,
      handledFocus: focusSession?.sessionId ?? null,
    });
  }

  function handleSwitchViewMode(nextMode: ForgeViewMode) {
    setViewMode(nextMode);
    onViewModeChange?.(nextMode);
  }

  function handleToggleReducedMotion() {
    const next = !reducedMotion;
    setReducedMotion(next);
    onReducedMotionChange?.(next);
  }

  function handleToggleSound() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    onSoundEnabledChange?.(next);
  }

  function handleSanctuaryThemeChange(next: SanctuaryThemeId) {
    if (sanctuaryTheme === undefined) {
      setStoredTheme(next);
    }
    onSanctuaryThemeChange?.(next);
  }

  const latestHandoff = handoffs[0] ?? null;
  const openHandoff = (handoff: ForgeSceneHandoff) => {
    if (onSelectHandoff) onSelectHandoff(handoff);
    else onOpenThread?.(handoff.targetThreadId, "chat");
  };

  return (
    <div
      data-slot="forge-page"
      data-sanctuary-theme={activeTheme}
      data-sync-state={syncState}
      data-view-mode={viewMode}
      className="forge-theme flex h-full min-h-0 flex-1 flex-col bg-forge-bg text-forge-ink"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-forge-border bg-forge-surface px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="text-sm font-bold tracking-wide text-forge-ember">{copy.roomTitle}</h1>
          {projectSelectorSlot ?? (
            <span className="truncate rounded-md border border-forge-border bg-forge-bg px-2.5 py-1 text-xs font-medium text-forge-ink">
              {projectName ??
                gt("No project", { $context: "Ancient Temple header project placeholder" })}
            </span>
          )}
          {syncState === "syncing" ? (
            <Badge variant="info" size="sm">
              <T>Syncing</T>
            </Badge>
          ) : null}
          {syncState === "disconnected" ? (
            <Badge variant="error" size="sm">
              <WifiOffIcon />
              <T>Disconnected</T>
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            data-slot="sanctuary-theme-select"
            aria-label={gt("Sanctuary theme")}
            className="h-7 rounded-md border border-forge-border bg-forge-bg px-2 text-xs font-medium text-forge-ink focus-visible:outline-2 focus-visible:outline-forge-ember sm:h-6"
            value={activeTheme}
            onChange={(event) =>
              handleSanctuaryThemeChange(event.currentTarget.value === "elden" ? "elden" : "wukong")
            }
          >
            <option value="wukong">{wukongOptionLabel}</option>
            <option value="elden">{eldenOptionLabel}</option>
          </select>
          {onOpenTeamConfig ? (
            <Button
              size="xs"
              variant="outline"
              disabled={writeDisabled || projectName === null}
              onClick={onOpenTeamConfig}
            >
              <UsersIcon />
              <T>Team</T>
            </Button>
          ) : null}
          {showWorkflowAction ? (
            <Button
              size="xs"
              variant="outline"
              disabled={projectName === null}
              onClick={onOpenWorkflows}
            >
              <WorkflowIcon />
              <T>Workflows</T>
            </Button>
          ) : null}
          <Button size="xs" variant="outline" onClick={onOpenSessions}>
            <MessageSquareIcon />
            <T>Sessions</T>
          </Button>
          <Button
            size="xs"
            variant={viewMode === "room" ? "secondary" : "ghost"}
            onClick={() => handleSwitchViewMode("room")}
          >
            {copy.roomViewLabel}
          </Button>
          <Button
            size="xs"
            variant={viewMode === "list" ? "secondary" : "ghost"}
            onClick={() => handleSwitchViewMode("list")}
          >
            <ListIcon />
            <T>Team list</T>
          </Button>
          <Button
            size="xs"
            variant={reducedMotion ? "secondary" : "ghost"}
            aria-pressed={reducedMotion}
            onClick={handleToggleReducedMotion}
          >
            <T>Reduced motion</T>
          </Button>
          {onSoundEnabledChange ? (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-pressed={soundEnabled}
              aria-label={soundEnabled ? copy.muteSoundLabel : copy.enableSoundLabel}
              onClick={handleToggleSound}
            >
              {soundEnabled ? <Volume2Icon /> : <VolumeXIcon />}
            </Button>
          ) : null}
          {topBarExtraSlot}
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={gt("Settings", { $context: "Open app settings from Ancient Temple" })}
            onClick={onOpenSettings}
          >
            <SettingsIcon />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          {viewMode === "room" ? (
            <>
              <ForgeScene
                sanctuaryTheme={activeTheme}
                members={activeMembers}
                selectedMemberId={resolvedSelectedId}
                reducedMotion={reducedMotion}
                handoffs={handoffs}
                dismissedErrorKeys={dismissedErrorKeys}
                {...(nowMs === undefined ? {} : { nowMs })}
                onSelectMember={handleSelectMember}
                onOpenTeamList={() => handleSwitchViewMode("list")}
                emptyMode={emptyMode}
                onEmptyAction={emptyMode === "no_project" ? onOpenProject : onOpenTeamConfig}
                writeDisabled={writeDisabled}
              />
              {isNarrow && activeMembers.length > 0 ? (
                <ForgeRosterPanel
                  variant="strip"
                  members={activeMembers}
                  selectedMemberId={resolvedSelectedId}
                  entityByMemberId={entityByMemberId}
                  sanctuaryTheme={activeTheme}
                  onSelect={handleSelectMember}
                />
              ) : null}
            </>
          ) : (
            <section
              aria-label={gt("Team list", { $context: "Forge accessible team list region" })}
              className="flex flex-1 flex-col gap-2 rounded-xl border border-forge-border bg-forge-surface-deep p-3"
            >
              {emptyMode === "no_project" ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                  <p className="text-sm font-medium text-forge-ink">
                    <T>No project selected</T>
                  </p>
                  <Button size="sm" disabled={writeDisabled} onClick={onOpenProject}>
                    <FolderOpenIcon />
                    <T>Open project</T>
                  </Button>
                </div>
              ) : listedMembers.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                  <p className="text-sm font-medium text-forge-ink">
                    <T>No bots configured for this project yet</T>
                  </p>
                  {onOpenTeamConfig ? (
                    <Button size="sm" disabled={writeDisabled} onClick={onOpenTeamConfig}>
                      <UsersIcon />
                      <T>Set up team</T>
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {listedMembers.map((member) => (
                    <ForgeTeamListRow
                      key={member.id}
                      member={member}
                      isSelected={member.id === resolvedSelectedId}
                      sanctuaryTheme={activeTheme}
                      onSelect={handleSelectMember}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {workflowPanelSlot}
        </div>

        {!isNarrow ? (
          <aside
            aria-label={gt("Selected session", { $context: "Forge detail sidebar region" })}
            className="flex min-h-0 w-80 shrink-0 flex-col border-s border-forge-border bg-forge-surface"
          >
            {activeMembers.length > 0 ? (
              <ForgeRosterPanel
                variant="sidebar"
                members={activeMembers}
                selectedMemberId={resolvedSelectedId}
                entityByMemberId={entityByMemberId}
                sanctuaryTheme={activeTheme}
                onSelect={handleSelectMember}
              />
            ) : null}
            <ForgeMemberDetailContent
              member={selectedMember}
              selectedSessionId={selectedSessionId}
              onSelectSessionId={selectSession}
              writeDisabled={writeDisabled}
              sanctuaryTheme={activeTheme}
              canDismissFromShrine={canDismissSelectedFromShrine}
              onDismissFromShrine={handleDismissFromShrine}
              onAssignMember={onAssignMember}
              onStopSession={onStopSession}
              onRetrySession={onRetrySession}
              onOpenThread={onOpenThread}
              onFixMemberConnection={onFixMemberConnection}
            />
          </aside>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-forge-border bg-forge-surface px-3 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant="secondary" size="sm">
            <T>Activity</T>
          </Badge>
          {latestHandoff ? (
            <button
              type="button"
              onClick={() => openHandoff(latestHandoff)}
              className="truncate text-left text-forge-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-forge-ember"
            >
              {latestHandoff.sourceLabel} → {latestHandoff.targetLabel}: {latestHandoff.goalSummary}
            </button>
          ) : (
            <span className="truncate text-forge-ink-subtle">
              <T>No confirmed handoffs yet.</T>
            </span>
          )}
        </div>
        {handoffs.length > 1 ? (
          <details className="relative ml-auto">
            <summary className="cursor-pointer rounded px-2 py-1 text-forge-ink focus-visible:outline-2 focus-visible:outline-forge-ember">
              <T>Handoff history</T>
            </summary>
            <ul className="absolute right-0 bottom-full z-20 mb-1 max-h-40 w-64 max-w-[80vw] overflow-y-auto rounded-md border border-forge-border bg-forge-surface p-1 shadow-md">
              {handoffs.slice(1).map((handoff) => (
                <li key={handoff.id}>
                  <button
                    type="button"
                    onClick={() => openHandoff(handoff)}
                    className="w-full rounded px-2 py-1 text-left text-forge-ink hover:bg-forge-bg focus-visible:outline-2 focus-visible:outline-forge-ember"
                  >
                    {handoff.sourceLabel} → {handoff.targetLabel}: {handoff.goalSummary}
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <Button
          size="xs"
          variant="outline"
          onClick={() => handleSwitchViewMode(viewMode === "room" ? "list" : "room")}
        >
          <ListIcon />
          {viewMode === "room" ? <T>Team list</T> : copy.roomViewLabel}
        </Button>
      </footer>

      {isNarrow ? (
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetPopup
            data-forge-theme=""
            data-sanctuary-theme={activeTheme}
            side="right"
            finalFocus={() => (openerRef.current?.isConnected ? openerRef.current : true)}
          >
            <SheetHeader>
              <SheetTitle>{selectedMember?.name ?? gt("Selected session")}</SheetTitle>
              <SheetDescription>
                {selectedMember?.roleLabel ??
                  gt("Inspect session progress and actions for this bot.")}
              </SheetDescription>
            </SheetHeader>
            <ForgeMemberDetailContent
              member={selectedMember}
              selectedSessionId={selectedSessionId}
              onSelectSessionId={selectSession}
              writeDisabled={writeDisabled}
              sanctuaryTheme={activeTheme}
              canDismissFromShrine={canDismissSelectedFromShrine}
              onDismissFromShrine={handleDismissFromShrine}
              onAssignMember={onAssignMember}
              onStopSession={onStopSession}
              onRetrySession={onRetrySession}
              onOpenThread={onOpenThread}
              onFixMemberConnection={onFixMemberConnection}
            />
          </SheetPopup>
        </Sheet>
      ) : null}
    </div>
  );
}
