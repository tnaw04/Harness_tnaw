import { T, useGT } from "gt-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "../ui/button";
import {
  FORGE_CANVAS_HEIGHT,
  FORGE_CANVAS_WIDTH,
  FORGE_PIXEL_ASSETS,
  renderForgeRoomCanvas,
} from "./assets/pixelAssets";
import {
  FORGE_SPRITE_CATALOG,
  assignMembersToStations,
  resolveActiveHandoffCue,
  resolveSceneSpriteFrame,
  resolveStatusIconIndex,
  type ForgeMemberActivityStatus,
  type ForgeSceneHandoff,
  type ForgeSceneMember,
  type ForgeSpriteId,
} from "./forgeSceneState";

export interface ForgeSceneProps {
  readonly members: readonly ForgeSceneMember[];
  readonly selectedMemberId: string | null;
  readonly reducedMotion: boolean;
  readonly handoffs?: readonly ForgeSceneHandoff[];
  readonly onSelectMember: (memberId: string, opener?: HTMLElement | null) => void;
  readonly onOpenTeamList?: () => void;
  readonly emptyMode?: "no_project" | "no_team" | null;
  readonly onEmptyAction?: (() => void) | undefined;
  readonly writeDisabled?: boolean;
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

export function ForgePixelSprite({
  spriteId,
  frame,
  scale = 2,
}: {
  readonly spriteId: ForgeSpriteId;
  readonly frame: 0 | 1 | 2 | 3;
  readonly scale?: 1 | 2;
}) {
  const pixelSize = 32 * scale;
  const sheetWidth = 128 * scale;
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
        src={FORGE_PIXEL_ASSETS.sprites[spriteId]}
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

export function ForgeStatusPixelIcon({ status }: { readonly status: ForgeMemberActivityStatus }) {
  const iconIndex = resolveStatusIconIndex(status);
  return (
    <span
      data-status-icon={status}
      className="relative inline-block size-4 shrink-0 overflow-hidden"
      aria-hidden="true"
    >
      <img
        alt=""
        draggable={false}
        src={FORGE_PIXEL_ASSETS.statusIcons}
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

function ForgeStationMemberButton({
  member,
  leftPercent,
  topPercent,
  isSelected,
  frame,
  onSelect,
}: {
  readonly member: ForgeSceneMember;
  readonly leftPercent: number;
  readonly topPercent: number;
  readonly isSelected: boolean;
  readonly frame: 0 | 1 | 2 | 3;
  readonly onSelect: (memberId: string, opener: HTMLElement | null) => void;
}) {
  const statusLabel = useForgeStatusLabel(member.status);
  const accentHex = FORGE_SPRITE_CATALOG[member.spriteId].accentHex;
  const accessibleName = `${member.name} · ${member.roleLabel} · ${statusLabel}`;

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={accessibleName}
      data-slot="forge-member-station"
      data-member-id={member.id}
      data-member-status={member.status}
      onClick={(event) => onSelect(member.id, event.currentTarget)}
      className="group absolute z-10 flex -translate-x-1/2 -translate-y-1/2 cursor-pointer flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-center transition-transform focus-visible:outline-2 focus-visible:outline-forge-ember"
      style={{
        left: `${leftPercent}%`,
        top: `${topPercent}%`,
      }}
    >
      <span
        className="flex items-center justify-center rounded-md border px-1.5 py-1 shadow-md"
        style={{
          backgroundColor: isSelected ? "rgba(36, 35, 43, 0.96)" : "rgba(20, 19, 22, 0.84)",
          borderColor: isSelected ? "#F2AC61" : accentHex,
          boxShadow: isSelected ? "0 0 0 2px rgba(242, 172, 97, 0.45)" : undefined,
        }}
      >
        <ForgePixelSprite spriteId={member.spriteId} frame={frame} scale={2} />
      </span>
      <span className="flex max-w-44 flex-col items-center rounded border border-forge-border bg-forge-bg/95 px-2 py-0.5 shadow-sm">
        <span className="flex items-center gap-1 text-xs font-semibold text-forge-ink">
          <ForgeStatusPixelIcon status={member.status} />
          <span className="truncate">{member.name}</span>
          {member.activeSessionCount > 1 ? (
            <span className="rounded bg-forge-surface px-1 text-3xs font-semibold text-forge-ember">
              {member.activeSessionCount}
            </span>
          ) : null}
        </span>
        <span className="truncate text-2xs text-forge-ink-muted">{member.roleLabel}</span>
        <span className="truncate text-3xs font-medium" style={{ color: accentHex }}>
          {statusLabel}
        </span>
      </span>
    </button>
  );
}

export function ForgeScene({
  members,
  selectedMemberId,
  reducedMotion,
  handoffs = [],
  onSelectMember,
  onOpenTeamList,
  emptyMode = null,
  onEmptyAction,
  writeDisabled = false,
}: ForgeSceneProps) {
  const gt = useGT();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseMapImageRef = useRef<HTMLImageElement | null>(null);
  const scrollImageRef = useRef<HTMLImageElement | null>(null);
  const [assetsLoadedTick, setAssetsLoadedTick] = useState(0);
  const [animationTick, setAnimationTick] = useState(0);
  const [handoffProgress, setHandoffProgress] = useState(0);
  const [seenHandoffIds, setSeenHandoffIds] = useState<ReadonlySet<string>>(() => new Set());
  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === "undefined" || !document.hidden,
  );

  const layout = assignMembersToStations(members);
  const activeHandoff = resolveActiveHandoffCue(
    handoffs,
    seenHandoffIds,
    layout.placed,
    reducedMotion,
  );
  const hasRunningMember = layout.placed.some((item) => item.member.status === "running");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads pixel sheet PNG images once for Canvas 2D rendering
  useEffect(() => {
    let active = true;
    const baseMap = new Image();
    const scroll = new Image();
    const markLoaded = () => {
      if (active) {
        setAssetsLoadedTick((value) => value + 1);
      }
    };
    baseMap.addEventListener("load", markLoaded);
    scroll.addEventListener("load", markLoaded);
    baseMap.src = FORGE_PIXEL_ASSETS.baseMap;
    scroll.src = FORGE_PIXEL_ASSETS.scroll;
    baseMapImageRef.current = baseMap;
    scrollImageRef.current = scroll;
    return () => {
      active = false;
      baseMap.removeEventListener("load", markLoaded);
      scroll.removeEventListener("load", markLoaded);
    };
  }, []);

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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives discrete pixel working frames only when visible, active, and motion is allowed
  useEffect(() => {
    if (reducedMotion || !documentVisible || !hasRunningMember) {
      return;
    }
    const interval = window.setInterval(() => {
      setAnimationTick((value) => (value + 1) % 60);
    }, 360);
    return () => {
      window.clearInterval(interval);
    };
  }, [documentVisible, hasRunningMember, reducedMotion]);

  const activeHandoffId = activeHandoff?.handoff.id ?? null;
  const activeHandoffMode = activeHandoff?.mode ?? null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- advances one-shot live scroll handoff arc then records its ID as seen
  useEffect(() => {
    if (!activeHandoffId || activeHandoffMode !== "scroll" || !documentVisible) {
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
  }, [activeHandoffId, activeHandoffMode, documentVisible]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- paints the pixel room tilemap onto the 2D canvas whenever state or loaded sheets change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const handoffArc =
      activeHandoff && activeHandoff.fromStation && activeHandoff.toStation
        ? {
            from: {
              xPercent: activeHandoff.fromStation.leftPercent,
              yPercent: activeHandoff.fromStation.topPercent,
            },
            to: {
              xPercent: activeHandoff.toStation.leftPercent,
              yPercent: activeHandoff.toStation.topPercent,
            },
            mode: activeHandoff.mode === "static" ? ("static" as const) : ("scroll" as const),
          }
        : null;
    renderForgeRoomCanvas(ctx, {
      images: {
        baseMap: assetsLoadedTick >= 0 ? baseMapImageRef.current : null,
        summonFx: null,
        scroll: assetsLoadedTick >= 0 ? scrollImageRef.current : null,
      },
      effects: [],
      shrinePulseFrame: reducedMotion ? 0 : animationTick,
      handoffArc,
      handoffProgress,
      reducedMotion,
    });
  }, [activeHandoff, animationTick, assetsLoadedTick, canvasRef, handoffProgress, reducedMotion]);

  const effectiveTick = reducedMotion || !documentVisible ? 0 : animationTick;

  return (
    <div
      data-slot="forge-scene"
      data-motion-mode={reducedMotion ? "reduced" : "normal"}
      data-visibility={documentVisible ? "visible" : "hidden"}
      className="forge-room-frame relative grid min-h-84 w-full flex-1 place-items-center overflow-hidden rounded-xl border border-forge-border bg-forge-bg"
    >
      <div className="forge-room-grid relative overflow-hidden bg-forge-bg">
        <canvas
          ref={canvasRef}
          width={FORGE_CANVAS_WIDTH}
          height={FORGE_CANVAS_HEIGHT}
          aria-label={gt("Forge pixel workshop scene", {
            $context: "aria label for the pixel art canvas",
          })}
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
              src={FORGE_PIXEL_ASSETS.scroll}
              className="block h-4 w-8 max-w-none object-cover object-left [image-rendering:pixelated]"
            />
            <span>
              {activeHandoff.handoff.sourceLabel} → {activeHandoff.handoff.targetLabel}
            </span>
          </div>
        ) : null}

        {layout.placed.map(({ member, station }) => (
          <ForgeStationMemberButton
            key={member.id}
            member={member}
            leftPercent={station.leftPercent}
            topPercent={station.topPercent}
            isSelected={member.id === selectedMemberId}
            frame={resolveSceneSpriteFrame(member.status, effectiveTick, reducedMotion)}
            onSelect={onSelectMember}
          />
        ))}

        {layout.overflow.length > 0 ? (
          <button
            type="button"
            data-slot="forge-overflow-cluster"
            onClick={onOpenTeamList}
            className="absolute right-3 bottom-3 z-20 flex cursor-pointer items-center gap-2 rounded-lg border border-forge-ember bg-forge-surface/95 px-3 py-2 text-xs font-semibold text-forge-ink shadow-md hover:bg-forge-surface-raised focus-visible:outline-2 focus-visible:outline-forge-ember"
          >
            <span className="rounded bg-forge-ember px-1.5 py-0.5 text-2xs font-bold text-forge-bg">
              +{layout.overflow.length}
            </span>
            <span>
              <T>More bots · Open team list</T>
            </span>
          </button>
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
                  <T>Open a project folder to set up your pixel workshop team and assign tasks.</T>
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
