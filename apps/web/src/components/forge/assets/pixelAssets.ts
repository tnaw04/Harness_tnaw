import scrollUrl from "./scroll.png";
import soulOrbsUrl from "./soul-orbs.png";
import statusIconsUrl from "./status-icons.png";
import summonFxUrl from "./summon-fx.png";
import templeBaseMapUrl from "./temple-base-map.png";
import wukongAlchemistUrl from "./wukong-alchemist.png";
import wukongDestinedUrl from "./wukong-destined.png";
import wukongTaoistUrl from "./wukong-taoist.png";
import type { ForgeSpriteId } from "../forgeSceneState";

export const FORGE_CANVAS_WIDTH = 384;
export const FORGE_CANVAS_HEIGHT = 216;
export const FORGE_SPRITE_FRAME_SIZE = 48;
export const FORGE_SUMMON_FX_FRAME_COUNT = 5;
export const FORGE_SOUL_ORB_SIZE = 16;

export type TempleWorkSlotRole = "code" | "read" | "run";

export interface TempleWorkSlotConfig {
  readonly id: string;
  readonly role: TempleWorkSlotRole;
  readonly xPercent: number;
  readonly yPercent: number;
}

export interface TempleMapConfig {
  readonly mapId: "wukong_ancient_temple";
  readonly canvasWidth: 384;
  readonly canvasHeight: 216;
  readonly centerShrine: {
    readonly xPercent: number;
    readonly yPercent: number;
    readonly orbRadiusXPercent: number;
    readonly orbRadiusYPercent: number;
  };
  readonly workSlots: readonly TempleWorkSlotConfig[];
}

export const TEMPLE_MAP_CONFIG: TempleMapConfig = {
  mapId: "wukong_ancient_temple",
  canvasWidth: FORGE_CANVAS_WIDTH,
  canvasHeight: FORGE_CANVAS_HEIGHT,
  centerShrine: {
    xPercent: 50,
    yPercent: 55,
    orbRadiusXPercent: 12,
    orbRadiusYPercent: 15,
  },
  workSlots: [
    { id: "code_1", role: "code", xPercent: 23, yPercent: 58 },
    { id: "code_2", role: "code", xPercent: 25, yPercent: 75 },
    { id: "read_1", role: "read", xPercent: 33, yPercent: 42 },
    { id: "read_2", role: "read", xPercent: 67, yPercent: 42 },
    { id: "run_1", role: "run", xPercent: 79, yPercent: 59 },
    { id: "run_2", role: "run", xPercent: 73, yPercent: 75 },
  ],
};

export const FORGE_PIXEL_ASSETS: {
  readonly baseMap: string;
  readonly summonFx: string;
  readonly soulOrbs: string;
  readonly scroll: string;
  readonly statusIcons: string;
  readonly sprites: Readonly<Record<ForgeSpriteId, string>>;
} = {
  baseMap: templeBaseMapUrl,
  summonFx: summonFxUrl,
  soulOrbs: soulOrbsUrl,
  scroll: scrollUrl,
  statusIcons: statusIconsUrl,
  sprites: {
    iron: wukongDestinedUrl,
    copper: wukongTaoistUrl,
    crystal: wukongAlchemistUrl,
  },
};

export interface ForgeCanvasTransitionEffect {
  readonly xPercent: number;
  readonly yPercent: number;
  readonly frame: 0 | 1 | 2 | 3 | 4;
}

export interface ForgeCanvasHandoffArc {
  readonly from: { readonly xPercent: number; readonly yPercent: number };
  readonly to: { readonly xPercent: number; readonly yPercent: number };
  readonly mode: "scroll" | "static";
}

const TEMPLE_PALETTE = {
  bg: "#121417",
  stoneA: "#1D2125",
  stoneB: "#23282D",
  border: "#485156",
  eaveDark: "#1B1E23",
  pillarRed: "#6B2420",
  ivory: "#F3EBDC",
  shrineGold: "#E8B85A",
  shrineAmber: "#D98A3C",
  scrollSeal: "#C6A2F4",
} as const;

function isImageReady(image: HTMLImageElement | null | undefined): image is HTMLImageElement {
  return Boolean(image && image.complete && image.naturalWidth > 0);
}

function percentToCanvasX(xPercent: number): number {
  return Math.round((xPercent / 100) * FORGE_CANVAS_WIDTH);
}

function percentToCanvasY(yPercent: number): number {
  return Math.round((yPercent / 100) * FORGE_CANVAS_HEIGHT);
}

function drawFallbackTempleRoom(
  ctx: CanvasRenderingContext2D,
  shrinePulseFrame: number,
  reducedMotion: boolean,
): void {
  ctx.fillStyle = TEMPLE_PALETTE.bg;
  ctx.fillRect(0, 0, FORGE_CANVAS_WIDTH, FORGE_CANVAS_HEIGHT);

  const tile = 24;
  const cols = Math.ceil(FORGE_CANVAS_WIDTH / tile);
  const rows = Math.ceil(FORGE_CANVAS_HEIGHT / tile);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = col * tile;
      const y = row * tile;
      if (row < 2) {
        ctx.fillStyle = (col + row) % 2 === 0 ? TEMPLE_PALETTE.eaveDark : "#171A1E";
      } else {
        ctx.fillStyle = (col + row) % 2 === 0 ? TEMPLE_PALETTE.stoneA : TEMPLE_PALETTE.stoneB;
      }
      ctx.fillRect(x, y, tile, tile);
    }
  }

  // Temple north pillars
  ctx.fillStyle = TEMPLE_PALETTE.pillarRed;
  for (const pillarX of [84, 152, 224, 292]) {
    ctx.fillRect(pillarX, 14, 8, 38);
  }

  // WorkStation stone pads
  ctx.fillStyle = TEMPLE_PALETTE.border;
  for (const slot of TEMPLE_MAP_CONFIG.workSlots) {
    const sx = percentToCanvasX(slot.xPercent);
    const sy = percentToCanvasY(slot.yPercent);
    ctx.fillRect(sx - 12, sy - 6, 24, 12);
  }

  // Keeper's Shrine fallback pedestal + flame glow
  const cx = percentToCanvasX(TEMPLE_MAP_CONFIG.centerShrine.xPercent);
  const cy = percentToCanvasY(TEMPLE_MAP_CONFIG.centerShrine.yPercent);
  ctx.fillStyle = "#2E353B";
  ctx.fillRect(cx - 16, cy - 8, 32, 18);
  ctx.fillStyle =
    !reducedMotion && shrinePulseFrame % 2 === 1
      ? TEMPLE_PALETTE.shrineGold
      : TEMPLE_PALETTE.shrineAmber;
  ctx.fillRect(cx - 6, cy - 16, 12, 12);
}

function drawTransitionEffects(
  ctx: CanvasRenderingContext2D,
  summonFx: HTMLImageElement | null,
  effects: readonly ForgeCanvasTransitionEffect[],
): void {
  const ready = isImageReady(summonFx);
  for (const effect of effects) {
    const cx = percentToCanvasX(effect.xPercent);
    const cy = percentToCanvasY(effect.yPercent);
    const frameIndex = Math.max(0, Math.min(FORGE_SUMMON_FX_FRAME_COUNT - 1, effect.frame));

    if (ready) {
      const destX = cx - Math.floor(FORGE_SPRITE_FRAME_SIZE / 2);
      const destY = cy - Math.floor(FORGE_SPRITE_FRAME_SIZE * 0.65);
      ctx.drawImage(
        summonFx,
        frameIndex * FORGE_SPRITE_FRAME_SIZE,
        0,
        FORGE_SPRITE_FRAME_SIZE,
        FORGE_SPRITE_FRAME_SIZE,
        destX,
        destY,
        FORGE_SPRITE_FRAME_SIZE,
        FORGE_SPRITE_FRAME_SIZE,
      );
    } else {
      const radius = 8 + (frameIndex === 2 ? 6 : frameIndex % 3) * 2;
      ctx.fillStyle = frameIndex === 2 ? "rgba(232, 184, 90, 0.45)" : "rgba(232, 184, 90, 0.25)";
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }
  }
}

function drawHandoffArc(
  ctx: CanvasRenderingContext2D,
  scrollImage: HTMLImageElement | null,
  handoffArc: ForgeCanvasHandoffArc,
  handoffProgress: number,
  shrinePulseFrame: number,
  reducedMotion: boolean,
): void {
  const startX = percentToCanvasX(handoffArc.from.xPercent);
  const startY = percentToCanvasY(handoffArc.from.yPercent) - 8;
  const endX = percentToCanvasX(handoffArc.to.xPercent);
  const endY = percentToCanvasY(handoffArc.to.yPercent) - 8;
  const ctrlX = Math.round((startX + endX) / 2);
  const ctrlY = Math.max(20, Math.min(startY, endY) - 34);

  const steps = 14;
  for (let index = 1; index < steps; index += 1) {
    const t = index / steps;
    const inv = 1 - t;
    const px = Math.round(inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX);
    const py = Math.round(inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY);
    ctx.fillStyle = index % 2 === 0 ? TEMPLE_PALETTE.shrineGold : TEMPLE_PALETTE.ivory;
    ctx.fillRect(px, py, 2, 2);
  }

  const t = handoffArc.mode === "static" ? 0.5 : Math.min(1, Math.max(0, handoffProgress));
  const inv = 1 - t;
  const scrollX = Math.round(inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX) - 8;
  const scrollY = Math.round(inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY) - 8;

  if (isImageReady(scrollImage)) {
    const scrollFrame = !reducedMotion && shrinePulseFrame % 2 === 1 ? 1 : 0;
    ctx.drawImage(scrollImage, scrollFrame * 16, 0, 16, 16, scrollX, scrollY, 16, 16);
  } else {
    ctx.fillStyle = TEMPLE_PALETTE.ivory;
    ctx.fillRect(scrollX + 3, scrollY + 5, 10, 6);
    ctx.fillStyle = TEMPLE_PALETTE.scrollSeal;
    ctx.fillRect(scrollX + 7, scrollY + 5, 2, 6);
  }
}

export function renderForgeRoomCanvas(
  ctx: CanvasRenderingContext2D,
  options: {
    readonly images: {
      readonly baseMap: HTMLImageElement | null;
      readonly summonFx: HTMLImageElement | null;
      readonly scroll: HTMLImageElement | null;
    };
    readonly effects: readonly ForgeCanvasTransitionEffect[];
    readonly shrinePulseFrame: number;
    readonly handoffArc: ForgeCanvasHandoffArc | null;
    readonly handoffProgress: number;
    readonly reducedMotion: boolean;
  },
): void {
  const { images, effects, shrinePulseFrame, handoffArc, handoffProgress, reducedMotion } = options;
  ctx.imageSmoothingEnabled = false;

  if (isImageReady(images.baseMap)) {
    ctx.drawImage(images.baseMap, 0, 0, FORGE_CANVAS_WIDTH, FORGE_CANVAS_HEIGHT);
  } else {
    drawFallbackTempleRoom(ctx, shrinePulseFrame, reducedMotion);
  }

  // Subtle ambient Keeper's Shrine glow at centerShrine
  const shrineX = percentToCanvasX(TEMPLE_MAP_CONFIG.centerShrine.xPercent);
  const shrineY = percentToCanvasY(TEMPLE_MAP_CONFIG.centerShrine.yPercent);
  const isPulseBright = !reducedMotion && shrinePulseFrame % 2 === 1;
  ctx.fillStyle = isPulseBright ? "rgba(232, 184, 90, 0.12)" : "rgba(232, 184, 90, 0.07)";
  ctx.fillRect(shrineX - 28, shrineY - 22, 56, 40);

  if (effects.length > 0) {
    drawTransitionEffects(ctx, images.summonFx, effects);
  }

  if (handoffArc) {
    drawHandoffArc(
      ctx,
      images.scroll,
      handoffArc,
      handoffProgress,
      shrinePulseFrame,
      reducedMotion,
    );
  }
}
