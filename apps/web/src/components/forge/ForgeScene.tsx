import { T, useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { type SanctuaryThemeId, useSanctuaryTheme } from "../../hooks/useSanctuaryTheme";
import { Button } from "../ui/button";
import {
  FORGE_CANVAS_HEIGHT,
  FORGE_CANVAS_WIDTH,
  FORGE_SOUL_ORB_SIZE,
  FORGE_SPRITE_FRAME_SIZE,
  getSanctuaryTheme,
  renderForgeRoomCanvas,
  type ForgeCanvasTransitionEffect,
} from "./assets/pixelAssets";
import { useSanctuaryCopy } from "./sanctuaryThemeCopy";
import {
  reconcileSummonLayout,
  resolveActiveHandoffCue,
  resolveSceneSpriteFrame,
  resolveSoulOrbIconIndex,
  resolveStatusIconIndex,
  type ForgeMemberActivityStatus,
  type ForgeSceneHandoff,
  type ForgeSceneMember,
  type ForgeSpriteId,
  type SoulOrbVariant,
  type SummonEntityLayout,
  type SummonLayoutSnapshot,
} from "./forgeSceneState";

export interface ForgeSceneProps {
  readonly sanctuaryTheme?: SanctuaryThemeId;
  readonly members: readonly ForgeSceneMember[];
  readonly selectedMemberId: string | null;
  readonly reducedMotion: boolean;
  readonly handoffs?: readonly ForgeSceneHandoff[];
  readonly dismissedErrorKeys?: ReadonlySet<string>;
  readonly nowMs?: number;
  readonly onSelectMember: (memberId: string, opener?: HTMLElement | null) => void;
  readonly onOpenTeamList?: () => void;
  readonly emptyMode?: "no_project" | "no_team" | null;
  readonly onEmptyAction?: (() => void) | undefined;
  readonly writeDisabled?: boolean;
}

const EMPTY_HANDOFFS: readonly ForgeSceneHandoff[] = [];
const EMPTY_DISMISSED_KEYS: ReadonlySet<string> = new Set();
const MAX_TIMEOUT_MS = 2_147_483_647;

interface LayoutTrack {
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly members: readonly ForgeSceneMember[];
  readonly dismissedErrorKeys: ReadonlySet<string>;
  readonly reducedMotion: boolean;
  readonly propNowMs: number | undefined;
  readonly snapshot: SummonLayoutSnapshot;
}

function areStringSetsEqual(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left === right) return true;
  if (left.size !== right.size) return false;
  for (const item of left) {
    if (!right.has(item)) return false;
  }
  return true;
}

function hasRunningSession(member: ForgeSceneMember): boolean {
  return (
    member.status === "running" || member.sessions.some((session) => session.status === "running")
  );
}

export function useForgeStatusLabel(status: ForgeMemberActivityStatus): string {
  const gt = useGT();
  switch (status) {
    case "idle":
      return gt("Idle", { $context: "Forge bot status" });
    case "starting":
      return gt("Starting", { $context: "Forge bot status" });
    case "running":
      return gt("Running", { $context: "Forge bot status" });
    case "awaiting_approval":
      return gt("Needs approval", { $context: "Forge bot status" });
    case "awaiting_input":
      return gt("Needs reply", { $context: "Forge bot status" });
    case "waiting_subtask":
      return gt("Waiting on another bot", { $context: "Forge bot status" });
    case "completed":
      return gt("Done", { $context: "Forge bot status" });
    case "error":
      return gt("Error", { $context: "Forge bot status" });
    case "interrupted":
      return gt("Interrupted", { $context: "Forge bot status" });
    case "stopped":
      return gt("Stopped", { $context: "Forge bot status" });
    case "misconfigured":
      return gt("Setup required", { $context: "Forge bot status" });
  }
}

function ThemedForgePixelSprite({
  spriteId,
  frame,
  scale,
  sanctuaryTheme,
}: {
  readonly spriteId: ForgeSpriteId;
  readonly frame: 0 | 1 | 2 | 3;
  readonly scale: 1 | 2;
  readonly sanctuaryTheme: SanctuaryThemeId;
}) {
  const assets = getSanctuaryTheme(sanctuaryTheme).assets;
  const pixelSize = scale === 1 ? 32 : FORGE_SPRITE_FRAME_SIZE;
  const sheetWidth = pixelSize * 4;
  return (
    <span
      data-sprite-id={spriteId}
      data-sprite-frame={String(frame)}
      className="relative block shrink-0 overflow-hidden"
      style={{ width: pixelSize, height: pixelSize }}
    >
      <img
        alt=""
        aria-hidden="true"
        draggable={false}
        src={assets.sprites[spriteId]}
        className="pointer-events-none block max-w-none select-none [image-rendering:pixelated]"
        style={{
          width: sheetWidth,
          height: pixelSize,
          transform: `translateX(${-frame * pixelSize}px)`,
        }}
      />
    </span>
  );
}

function StoredForgePixelSprite({
  spriteId,
  frame,
  scale,
}: {
  readonly spriteId: ForgeSpriteId;
  readonly frame: 0 | 1 | 2 | 3;
  readonly scale: 1 | 2;
}) {
  const [storedTheme] = useSanctuaryTheme();
  return (
    <ThemedForgePixelSprite
      spriteId={spriteId}
      frame={frame}
      scale={scale}
      sanctuaryTheme={storedTheme}
    />
  );
}

export function ForgePixelSprite({
  spriteId,
  frame,
  scale = 2,
  sanctuaryTheme,
}: {
  readonly spriteId: ForgeSpriteId;
  readonly frame: 0 | 1 | 2 | 3;
  readonly scale?: 1 | 2;
  readonly sanctuaryTheme?: SanctuaryThemeId;
}) {
  if (sanctuaryTheme !== undefined) {
    return (
      <ThemedForgePixelSprite
        spriteId={spriteId}
        frame={frame}
        scale={scale}
        sanctuaryTheme={sanctuaryTheme}
      />
    );
  }
  return <StoredForgePixelSprite spriteId={spriteId} frame={frame} scale={scale} />;
}

function ThemedForgeSoulOrbIcon({
  variant,
  sanctuaryTheme,
}: {
  readonly variant: SoulOrbVariant;
  readonly sanctuaryTheme: SanctuaryThemeId;
}) {
  const assets = getSanctuaryTheme(sanctuaryTheme).assets;
  const iconIndex = resolveSoulOrbIconIndex(variant);
  const orbSize = FORGE_SOUL_ORB_SIZE;
  const sheetWidth = orbSize * 3;
  return (
    <span
      data-soul-orb-variant={variant}
      data-soul-orb-index={String(iconIndex)}
      className="relative inline-block shrink-0 overflow-hidden"
      style={{ width: orbSize, height: orbSize }}
      aria-hidden="true"
    >
      <img
        alt=""
        draggable={false}
        src={assets.soulOrbs}
        className="pointer-events-none block max-w-none select-none [image-rendering:pixelated]"
        style={{
          width: sheetWidth,
          height: orbSize,
          transform: `translateX(${-iconIndex * orbSize}px)`,
        }}
      />
    </span>
  );
}

function StoredForgeSoulOrbIcon({ variant }: { readonly variant: SoulOrbVariant }) {
  const [storedTheme] = useSanctuaryTheme();
  return <ThemedForgeSoulOrbIcon variant={variant} sanctuaryTheme={storedTheme} />;
}

export function ForgeSoulOrbIcon({
  variant,
  sanctuaryTheme,
}: {
  readonly variant: SoulOrbVariant;
  readonly sanctuaryTheme?: SanctuaryThemeId;
}) {
  if (sanctuaryTheme !== undefined) {
    return <ThemedForgeSoulOrbIcon variant={variant} sanctuaryTheme={sanctuaryTheme} />;
  }
  return <StoredForgeSoulOrbIcon variant={variant} />;
}

export function ForgeStatusPixelIcon({ status }: { readonly status: ForgeMemberActivityStatus }) {
  const iconIndex = resolveStatusIconIndex(status);
  const statusIconsUrl = getSanctuaryTheme("wukong").assets.statusIcons;
  return (
    <span
      data-status-icon={status}
      className="relative inline-block size-4 shrink-0 overflow-hidden"
      aria-hidden="true"
    >
      <img
        alt=""
        draggable={false}
        src={statusIconsUrl}
        className="pointer-events-none block max-w-none select-none [image-rendering:pixelated]"
        style={{
          width: 128,
          height: 16,
          transform: `translateX(${-iconIndex * 16}px)`,
        }}
      />
    </span>
  );
}

function TempleCharacterButton({
  entity,
  isSelected,
  frame,
  sanctuaryTheme,
  onSelect,
}: {
  readonly entity: SummonEntityLayout;
  readonly isSelected: boolean;
  readonly frame: 0 | 1 | 2 | 3;
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly onSelect: (memberId: string, opener: HTMLElement | null) => void;
}) {
  const gt = useGT();
  const { member, auraHex, hasAttentionBadge, isClone, slotId, visualState } = entity;
  const statusLabel = useForgeStatusLabel(member.status);
  const cloneLabel = gt("Clone", {
    $context: "Badge and accessible label for an overflow clone in the temple",
  });
  const attentionLabel = gt("Needs attention", {
    $context: "Badge on a running multi-session bot that also awaits approval or reply",
  });

  const nameParts = [`${member.name} · ${member.roleLabel} · ${statusLabel}`];
  if (isClone) {
    nameParts.push(cloneLabel);
  }
  if (hasAttentionBadge) {
    nameParts.push(attentionLabel);
  }
  const accessibleName = nameParts.join(" · ");

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={accessibleName}
      data-slot="forge-member-station"
      data-member-id={member.id}
      data-member-status={member.status}
      data-visual-state={visualState}
      data-is-clone={String(isClone)}
      data-slot-id={slotId ?? undefined}
      data-aura-hex={auraHex}
      onClick={(event) => onSelect(member.id, event.currentTarget)}
      className={`group absolute z-10 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-center transition-transform focus-visible:outline-2 focus-visible:outline-forge-ember ${
        isClone ? "opacity-80" : ""
      }`}
      style={{
        left: `${entity.xPercent}%`,
        top: `${entity.yPercent}%`,
      }}
    >
      <span className="relative flex items-center justify-center">
        <span
          className="flex items-center justify-center rounded-md border px-1.5 py-1 shadow-md"
          style={{
            backgroundColor: isSelected
              ? "color-mix(in srgb, var(--color-forge-surface-raised) 96%, transparent)"
              : "color-mix(in srgb, var(--color-forge-bg) 86%, transparent)",
            borderColor: auraHex,
            boxShadow: isSelected
              ? `0 0 0 2px var(--color-forge-ember), 0 0 10px ${auraHex}55`
              : isClone
                ? `0 0 8px ${auraHex}66`
                : undefined,
          }}
        >
          <ForgePixelSprite
            spriteId={member.spriteId}
            frame={frame}
            scale={2}
            sanctuaryTheme={sanctuaryTheme}
          />
        </span>
        {hasAttentionBadge ? (
          <span
            data-slot="temple-attention-badge"
            className="absolute -top-2 -right-2 rounded-full border border-forge-bg bg-forge-ember px-1.5 py-0.5 text-3xs leading-none font-bold text-forge-bg shadow-sm"
          >
            {attentionLabel}
          </span>
        ) : null}
      </span>

      <span className="flex max-w-44 flex-col items-center rounded border border-forge-border bg-forge-bg/95 px-2 py-0.5 shadow-sm">
        <span className="flex max-w-full items-center gap-1 text-xs font-semibold text-forge-ink">
          <ForgeStatusPixelIcon status={member.status} />
          <span className="truncate">{member.name}</span>
          {isClone ? (
            <span
              data-slot="temple-clone-badge"
              className="shrink-0 rounded border px-1 text-3xs font-semibold"
              style={{ borderColor: auraHex, color: auraHex }}
            >
              {cloneLabel}
            </span>
          ) : null}
          {member.activeSessionCount > 1 ? (
            <span className="shrink-0 rounded bg-forge-surface px-1 text-3xs font-semibold text-forge-ember">
              {member.activeSessionCount}
            </span>
          ) : null}
        </span>
        <span className="max-w-full truncate text-2xs text-forge-ink-muted">
          {member.roleLabel}
        </span>
        <span className="max-w-full truncate text-3xs font-medium" style={{ color: auraHex }}>
          {statusLabel}
        </span>
      </span>
    </button>
  );
}

function TempleSoulOrbButton({
  entity,
  isSelected,
  sanctuaryTheme,
  onSelect,
}: {
  readonly entity: SummonEntityLayout;
  readonly isSelected: boolean;
  readonly sanctuaryTheme: SanctuaryThemeId;
  readonly onSelect: (memberId: string, opener: HTMLElement | null) => void;
}) {
  const gt = useGT();
  const { member, orbVariant } = entity;
  const variant: SoulOrbVariant = orbVariant ?? "attention";
  const variantHex = getSanctuaryTheme(sanctuaryTheme).soulOrbAccents[variant];
  const statusLabel = useForgeStatusLabel(member.status);
  const orbKindLabel =
    variant === "error"
      ? gt("Soul orb error", { $context: "Accessible label for error soul orb" })
      : variant === "waiting"
        ? gt("Soul orb waiting", { $context: "Accessible label for waiting soul orb" })
        : gt("Soul orb attention", { $context: "Accessible label for attention soul orb" });

  const accessibleName = `${member.name} · ${orbKindLabel} · ${statusLabel}`;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={accessibleName}
      data-slot="temple-soul-orb"
      data-member-id={member.id}
      data-member-status={member.status}
      data-visual-state="SOUL_ORB"
      data-orb-variant={variant}
      onClick={(event) => onSelect(member.id, event.currentTarget)}
      className="group absolute z-10 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1 rounded-lg px-1.5 py-1 text-center transition-transform focus-visible:outline-2 focus-visible:outline-forge-ember"
      style={{
        left: `${entity.xPercent}%`,
        top: `${entity.yPercent}%`,
      }}
    >
      <span
        className="relative flex items-center justify-center rounded-full border p-1.5 shadow-md"
        style={{
          backgroundColor: isSelected
            ? "color-mix(in srgb, var(--color-forge-surface-raised) 96%, transparent)"
            : "color-mix(in srgb, var(--color-forge-bg) 90%, transparent)",
          borderColor: isSelected ? "var(--color-forge-ember)" : variantHex,
          boxShadow: isSelected
            ? `0 0 0 2px var(--color-forge-ember), 0 0 10px ${variantHex}66`
            : `0 0 8px ${variantHex}55`,
        }}
      >
        <ForgeSoulOrbIcon variant={variant} sanctuaryTheme={sanctuaryTheme} />
        <span
          aria-hidden="true"
          className="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-forge-bg"
          style={{ backgroundColor: variantHex }}
        />
      </span>
      <span className="flex max-w-36 flex-col items-center rounded border border-forge-border bg-forge-bg/95 px-1.5 py-0.5 shadow-sm">
        <span className="max-w-full truncate text-2xs font-semibold text-forge-ink">
          {member.name}
        </span>
        <span className="max-w-full truncate text-3xs font-medium" style={{ color: variantHex }}>
          {statusLabel}
        </span>
      </span>
    </button>
  );
}

export function ForgeScene({
  sanctuaryTheme,
  members,
  selectedMemberId,
  reducedMotion,
  handoffs = EMPTY_HANDOFFS,
  dismissedErrorKeys = EMPTY_DISMISSED_KEYS,
  nowMs,
  onSelectMember,
  onOpenTeamList,
  emptyMode = null,
  onEmptyAction,
  writeDisabled = false,
}: ForgeSceneProps) {
  const [storedTheme] = useSanctuaryTheme();
  const activeTheme = sanctuaryTheme ?? storedTheme;
  const theme = getSanctuaryTheme(activeTheme);
  const copy = useSanctuaryCopy(activeTheme);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseMapImageRef = useRef<HTMLImageElement | null>(null);
  const summonFxImageRef = useRef<HTMLImageElement | null>(null);
  const scrollImageRef = useRef<HTMLImageElement | null>(null);
  const [assetsLoadedTick, setAssetsLoadedTick] = useState(0);
  const [animationTick, setAnimationTick] = useState(0);
  const [handoffProgress, setHandoffProgress] = useState(0);
  const [seenHandoffIds, setSeenHandoffIds] = useState<ReadonlySet<string>>(() => new Set());
  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === "undefined" || !document.hidden,
  );

  const [track, setTrack] = useState<LayoutTrack>(() => ({
    sanctuaryTheme: activeTheme,
    members,
    dismissedErrorKeys,
    reducedMotion,
    propNowMs: nowMs,
    snapshot: reconcileSummonLayout({
      members,
      previous: null,
      nowMs: nowMs ?? Date.now(),
      reducedMotion,
      dismissedErrorKeys,
      mapConfig: theme.mapConfig,
    }),
  }));

  const inputsChanged =
    track.sanctuaryTheme !== activeTheme ||
    track.members !== members ||
    !areStringSetsEqual(track.dismissedErrorKeys, dismissedErrorKeys) ||
    track.reducedMotion !== reducedMotion ||
    track.propNowMs !== nowMs;

  if (inputsChanged) {
    setTrack((prev) => ({
      sanctuaryTheme: activeTheme,
      members,
      dismissedErrorKeys,
      reducedMotion,
      propNowMs: nowMs,
      snapshot: reconcileSummonLayout({
        members,
        previous: prev.snapshot,
        nowMs: nowMs ?? Date.now(),
        reducedMotion,
        dismissedErrorKeys,
        mapConfig: theme.mapConfig,
      }),
    }));
  }

  const layout = track.snapshot;
  const stabilizedDismissedErrorKeys = track.dismissedErrorKeys;
  const activeHandoff = resolveActiveHandoffCue(
    handoffs,
    seenHandoffIds,
    layout.entities,
    reducedMotion,
  );
  const hasActiveRunningMember = layout.entities.some(
    (entity) => entity.visualState === "ACTIVE" && hasRunningSession(entity.member),
  );
  const nextExpiryMs = layout.nextExpiryMs;
  const hasActiveTransitions = layout.hasActiveTransitions;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads pixel sheet PNG images for the active sanctuary theme for Canvas 2D rendering
  useEffect(() => {
    let active = true;
    const baseMap = new Image();
    const summonFx = new Image();
    const scroll = new Image();
    const markLoaded = () => {
      if (active) {
        setAssetsLoadedTick((value) => value + 1);
      }
    };
    baseMap.addEventListener("load", markLoaded);
    summonFx.addEventListener("load", markLoaded);
    scroll.addEventListener("load", markLoaded);
    baseMap.src = theme.assets.baseMap;
    summonFx.src = theme.assets.summonFx;
    scroll.src = theme.assets.scroll;
    baseMapImageRef.current = baseMap;
    summonFxImageRef.current = summonFx;
    scrollImageRef.current = scroll;
    return () => {
      active = false;
      baseMap.removeEventListener("load", markLoaded);
      summonFx.removeEventListener("load", markLoaded);
      scroll.removeEventListener("load", markLoaded);
    };
  }, [theme.assets.baseMap, theme.assets.scroll, theme.assets.summonFx]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- pauses animation loops when desktop window is hidden
  useEffect(() => {
    const handleVisibility = () => {
      setDocumentVisible(!document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- schedules one timer to expire the earliest 30s completed grace period into DISMISSING or DORMANT
  useEffect(() => {
    if (nowMs !== undefined || nextExpiryMs === null || !documentVisible) {
      return;
    }
    const delayMs = Math.max(0, nextExpiryMs - Date.now()) + 16;
    const timer = window.setTimeout(
      () => {
        const currentNowMs = Date.now();
        setTrack((prev) => ({
          ...prev,
          snapshot: reconcileSummonLayout({
            members,
            previous: prev.snapshot,
            nowMs: currentNowMs,
            reducedMotion,
            dismissedErrorKeys: stabilizedDismissedErrorKeys,
            mapConfig: getSanctuaryTheme(prev.sanctuaryTheme).mapConfig,
          }),
        }));
      },
      Math.min(delayMs, MAX_TIMEOUT_MS),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [documentVisible, members, nextExpiryMs, nowMs, reducedMotion, stabilizedDismissedErrorKeys]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- advances finite 800ms summon and 600ms dismiss transitions only while active, visible, and motion is allowed
  useEffect(() => {
    if (nowMs !== undefined || reducedMotion || !documentVisible || !hasActiveTransitions) {
      return;
    }
    const interval = window.setInterval(() => {
      const currentNowMs = Date.now();
      setTrack((prev) => ({
        ...prev,
        snapshot: reconcileSummonLayout({
          members,
          previous: prev.snapshot,
          nowMs: currentNowMs,
          reducedMotion,
          dismissedErrorKeys: stabilizedDismissedErrorKeys,
          mapConfig: getSanctuaryTheme(prev.sanctuaryTheme).mapConfig,
        }),
      }));
    }, 120);
    return () => {
      window.clearInterval(interval);
    };
  }, [
    documentVisible,
    hasActiveTransitions,
    members,
    nowMs,
    reducedMotion,
    stabilizedDismissedErrorKeys,
  ]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives discrete pixel working frames only when visible, active, and motion is allowed
  useEffect(() => {
    if (reducedMotion || !documentVisible || !hasActiveRunningMember) {
      return;
    }
    const interval = window.setInterval(() => {
      setAnimationTick((value) => (value + 1) % 60);
    }, 360);
    return () => {
      window.clearInterval(interval);
    };
  }, [documentVisible, hasActiveRunningMember, reducedMotion]);

  const activeHandoffId = activeHandoff?.handoff.id ?? null;
  const activeHandoffMode = activeHandoff?.mode ?? null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- advances one-shot live scroll handoff arc then records its ID as seen
  useEffect(() => {
    if (!activeHandoffId || activeHandoffMode !== "scroll" || !documentVisible || reducedMotion) {
      return;
    }
    let step = 0;
    const totalSteps = 24;
    const interval = window.setInterval(() => {
      step += 1;
      setHandoffProgress(step / totalSteps);
      if (step >= totalSteps) {
        window.clearInterval(interval);
        setSeenHandoffIds((current) => {
          const next = new Set(current);
          next.add(activeHandoffId);
          return next;
        });
        setHandoffProgress(0);
      }
    }, 45);
    return () => {
      window.clearInterval(interval);
    };
  }, [activeHandoffId, activeHandoffMode, documentVisible, reducedMotion]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints the Ancient Temple tilemap, summon VFX, and handoff scroll onto Canvas 2D
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const transitionEffects: ForgeCanvasTransitionEffect[] = [];
    for (const entity of layout.entities) {
      if (
        (entity.visualState === "SUMMONING" || entity.visualState === "DISMISSING") &&
        entity.transitionFrame !== null
      ) {
        transitionEffects.push({
          xPercent: entity.xPercent,
          yPercent: entity.yPercent,
          frame: entity.transitionFrame,
        });
      }
    }

    const handoffArc =
      activeHandoff && activeHandoff.fromPoint && activeHandoff.toPoint
        ? {
            from: activeHandoff.fromPoint,
            to: activeHandoff.toPoint,
            mode: activeHandoff.mode === "static" ? ("static" as const) : ("scroll" as const),
          }
        : null;

    renderForgeRoomCanvas(ctx, {
      themeId: activeTheme,
      images: {
        baseMap: assetsLoadedTick >= 0 ? baseMapImageRef.current : null,
        summonFx: assetsLoadedTick >= 0 ? summonFxImageRef.current : null,
        scroll: assetsLoadedTick >= 0 ? scrollImageRef.current : null,
      },
      effects: transitionEffects,
      shrinePulseFrame: reducedMotion ? 0 : animationTick,
      handoffArc,
      handoffProgress,
      reducedMotion,
    });
  }, [
    activeHandoff,
    activeTheme,
    animationTick,
    assetsLoadedTick,
    handoffProgress,
    layout.entities,
    reducedMotion,
  ]);

  const effectiveTick = reducedMotion || !documentVisible ? 0 : animationTick;
  const visibleButtons = layout.entities.filter(
    (entity) => entity.visualState !== "DISMISSING" && entity.visualState !== "DORMANT",
  );
  const showDormantHint =
    emptyMode === null &&
    visibleButtons.length === 0 &&
    layout.dormant.length > 0 &&
    !layout.hasActiveTransitions;

  return (
    <div
      data-slot="forge-scene"
      data-sanctuary-theme={activeTheme}
      data-motion-mode={reducedMotion ? "reduced" : "normal"}
      data-visibility={documentVisible ? "visible" : "hidden"}
      className="forge-room-frame relative grid min-h-84 w-full flex-1 place-items-center overflow-hidden rounded-xl border border-forge-border bg-forge-bg"
    >
      <div className="forge-room-grid relative overflow-hidden bg-forge-bg">
        <canvas
          ref={canvasRef}
          width={FORGE_CANVAS_WIDTH}
          height={FORGE_CANVAS_HEIGHT}
          aria-label={copy.canvasAriaLabel}
          className="block size-full object-fill [image-rendering:pixelated]"
        />

        {activeHandoff ? (
          <div
            data-handoff-mode={activeHandoff.mode}
            className="pointer-events-none absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-forge-ember/60 bg-forge-bg/95 px-3 py-1 text-xs font-medium text-forge-ink shadow-lg"
          >
            <img
              alt=""
              aria-hidden="true"
              src={theme.assets.scroll}
              className="block h-4 w-8 max-w-none object-cover object-left [image-rendering:pixelated]"
            />
            <span>
              {activeHandoff.handoff.sourceLabel} → {activeHandoff.handoff.targetLabel}
            </span>
          </div>
        ) : null}

        {visibleButtons.map((entity) => {
          if (entity.visualState === "SOUL_ORB") {
            return (
              <TempleSoulOrbButton
                key={entity.member.id}
                entity={entity}
                isSelected={entity.member.id === selectedMemberId}
                sanctuaryTheme={activeTheme}
                onSelect={onSelectMember}
              />
            );
          }

          const frameStatus = hasRunningSession(entity.member) ? "running" : entity.member.status;
          const frame =
            entity.visualState === "SUMMONING"
              ? 3
              : resolveSceneSpriteFrame(frameStatus, effectiveTick, reducedMotion);

          return (
            <TempleCharacterButton
              key={entity.member.id}
              entity={entity}
              isSelected={entity.member.id === selectedMemberId}
              frame={frame}
              sanctuaryTheme={activeTheme}
              onSelect={onSelectMember}
            />
          );
        })}

        {showDormantHint ? (
          <div
            data-slot="temple-dormant-hint"
            className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center"
          >
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-forge-border bg-forge-surface/95 px-3 py-1.5 text-xs text-forge-ink shadow-md">
              <span className="text-forge-ink-muted">
                <T>All bots are resting. Select a bot from the roster to summon them.</T>
              </span>
              {onOpenTeamList ? (
                <Button size="xs" variant="outline" onClick={onOpenTeamList}>
                  <T>Open roster</T>
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {emptyMode !== null ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center p-4">
            <div className="flex max-w-sm flex-col items-center gap-3 rounded-xl border border-forge-border bg-forge-surface p-5 text-center shadow-xl">
              <p className="text-base font-semibold text-forge-ink">
                {emptyMode === "no_project" ? (
                  <T>No project selected</T>
                ) : (
                  <T>No bots configured for this project yet</T>
                )}
              </p>
              <p className="text-xs leading-relaxed text-forge-ink-muted">
                {emptyMode === "no_project" ? (
                  copy.noProjectHint
                ) : (
                  <T>
                    Add members using your connected Codex, Claude, or Antigravity CLIs and assign
                    their roles.
                  </T>
                )}
              </p>
              {onEmptyAction ? (
                <Button size="sm" disabled={writeDisabled} onClick={onEmptyAction}>
                  {emptyMode === "no_project" ? <T>Open project</T> : <T>Set up team</T>}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
