import eldenKnightUrl from "./elden-knight.png";
import eldenMageUrl from "./elden-mage.png";
import eldenMaidenUrl from "./elden-maiden.png";
import eldenSoulOrbsUrl from "./elden-soul-orbs.png";
import eldenSummonFxUrl from "./elden-summon-fx.png";
import roundtableBaseMapUrl from "./roundtable-base-map.png";
import scrollUrl from "./scroll.png";
import soulOrbsUrl from "./soul-orbs.png";
import statusIconsUrl from "./status-icons.png";
import summonFxUrl from "./summon-fx.png";
import templeBaseMapUrl from "./temple-base-map.png";
import wukongAlchemistUrl from "./wukong-alchemist.png";
import wukongDestinedUrl from "./wukong-destined.png";
import wukongTaoistUrl from "./wukong-taoist.png";
import { DEFAULT_SANCTUARY_THEME, type SanctuaryThemeId } from "../../../hooks/useSanctuaryTheme";
import type { ForgeSpriteId, SoulOrbVariant } from "../forgeSceneState";

export const FORGE_CANVAS_WIDTH = 384;
export const FORGE_CANVAS_HEIGHT = 216;
export const FORGE_SPRITE_FRAME_SIZE = 48;
export const FORGE_SUMMON_FX_FRAME_COUNT = 5;
export const FORGE_SOUL_ORB_SIZE = 16;

export type TempleWorkSlotRole = "code" | "read" | "run";
export type SanctuaryMapId = "wukong_ancient_temple" | "elden_roundtable_hold";

export interface TempleWorkSlotConfig {
  readonly id: string;
  readonly role: TempleWorkSlotRole;
  readonly xPercent: number;
  readonly yPercent: number;
}

export interface TempleMapConfig {
  readonly mapId: SanctuaryMapId;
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

export interface SanctuaryThemeAssets {
  readonly baseMap: string;
  readonly summonFx: string;
  readonly soulOrbs: string;
  readonly scroll: string;
  readonly statusIcons: string;
  readonly sprites: Readonly<Record<ForgeSpriteId, string>>;
}

export interface SanctuaryCanvasPalette {
  readonly bg: string;
  readonly stoneA: string;
  readonly stoneB: string;
  readonly border: string;
  readonly northPrimary: string;
  readonly northSecondary: string;
  readonly structureAccent: string;
  readonly centerPedestal: string;
  readonly centerFlameBright: string;
  readonly centerFlameDim: string;
  readonly centerGlowRgb: string;
  readonly summonFxRgb: string;
  readonly handoffDotPrimary: string;
  readonly handoffDotSecondary: string;
  readonly scrollSeal: string;
}

export interface SanctuaryThemeDefinition {
  readonly id: SanctuaryThemeId;
  readonly mapConfig: TempleMapConfig;
  readonly assets: SanctuaryThemeAssets;
  readonly soulOrbAccents: Readonly<Record<SoulOrbVariant, string>>;
  readonly canvasPalette: SanctuaryCanvasPalette;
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

export const ROUNDTABLE_MAP_CONFIG: TempleMapConfig = {
  mapId: "elden_roundtable_hold",
  canvasWidth: FORGE_CANVAS_WIDTH,
  canvasHeight: FORGE_CANVAS_HEIGHT,
  centerShrine: {
    xPercent: 51,
    yPercent: 56,
    orbRadiusXPercent: 17,
    orbRadiusYPercent: 21,
  },
  workSlots: [
    { id: "code_1", role: "code", xPercent: 22, yPercent: 55 },
    { id: "code_2", role: "code", xPercent: 22, yPercent: 80 },
    { id: "read_1", role: "read", xPercent: 25, yPercent: 38 },
    { id: "read_2", role: "read", xPercent: 75, yPercent: 38 },
    { id: "run_1", role: "run", xPercent: 83, yPercent: 55 },
    { id: "run_2", role: "run", xPercent: 83, yPercent: 80 },
  ],
};

export const FORGE_PIXEL_ASSETS: SanctuaryThemeAssets = {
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

const ELDEN_PIXEL_ASSETS: SanctuaryThemeAssets = {
  baseMap: roundtableBaseMapUrl,
  summonFx: eldenSummonFxUrl,
  soulOrbs: eldenSoulOrbsUrl,
  scroll: scrollUrl,
  statusIcons: statusIconsUrl,
  sprites: {
    iron: eldenKnightUrl,
    copper: eldenMageUrl,
    crystal: eldenMaidenUrl,
  },
};

export const SANCTUARY_THEMES: Readonly<Record<SanctuaryThemeId, SanctuaryThemeDefinition>> = {
  wukong: {
    id: "wukong",
    mapConfig: TEMPLE_MAP_CONFIG,
    assets: FORGE_PIXEL_ASSETS,
    soulOrbAccents: {
      attention: "#F0B95B",
      waiting: "#6AD3D6",
      error: "#E05A4F",
    },
    canvasPalette: {
      bg: "#121417",
      stoneA: "#1D2125",
      stoneB: "#23282D",
      border: "#485156",
      northPrimary: "#1B1E23",
      northSecondary: "#171A1E",
      structureAccent: "#6B2420",
      centerPedestal: "#2E353B",
      centerFlameBright: "#E8B85A",
      centerFlameDim: "#D98A3C",
      centerGlowRgb: "232, 184, 90",
      summonFxRgb: "232, 184, 90",
      handoffDotPrimary: "#E8B85A",
      handoffDotSecondary: "#F3EBDC",
      scrollSeal: "#C6A2F4",
    },
  },
  elden: {
    id: "elden",
    mapConfig: ROUNDTABLE_MAP_CONFIG,
    assets: ELDEN_PIXEL_ASSETS,
    soulOrbAccents: {
      attention: "#F0C46A",
      waiting: "#63B8FF",
      error: "#E05A52",
    },
    canvasPalette: {
      bg: "#111419",
      stoneA: "#1B2028",
      stoneB: "#222933",
      border: "#4A5568",
      northPrimary: "#161B22",
      northSecondary: "#12161D",
      structureAccent: "#2E3746",
      centerPedestal: "#2E3746",
      centerFlameBright: "#F0C46A",
      centerFlameDim: "#D49E3D",
      centerGlowRgb: "240, 196, 106",
      summonFxRgb: "240, 196, 106",
      handoffDotPrimary: "#F0C46A",
      handoffDotSecondary: "#63B8FF",
      scrollSeal: "#63B8FF",
    },
  },
};

export function getSanctuaryTheme(themeId: SanctuaryThemeId): SanctuaryThemeDefinition {
  return SANCTUARY_THEMES[themeId];
}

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

function isImageReady(image: HTMLImageElement | null | undefined): image is HTMLImageElement {
  return Boolean(image && image.complete && image.naturalWidth > 0);
}

function percentToCanvasX(xPercent: number): number {
  return Math.round((xPercent / 100) * FORGE_CANVAS_WIDTH);
}

function percentToCanvasY(yPercent: number): number {
  return Math.round((yPercent / 100) * FORGE_CANVAS_HEIGHT);
}

function drawFallbackSanctuaryRoom(
  ctx: CanvasRenderingContext2D,
  theme: SanctuaryThemeDefinition,
  shrinePulseFrame: number,
  reducedMotion: boolean,
): void {
  const { canvasPalette: palette, mapConfig } = theme;
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, FORGE_CANVAS_WIDTH, FORGE_CANVAS_HEIGHT);

  const tile = 24;
  const cols = Math.ceil(FORGE_CANVAS_WIDTH / tile);
  const rows = Math.ceil(FORGE_CANVAS_HEIGHT / tile);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const x = col * tile;
      const y = row * tile;
      if (row < 2) {
        ctx.fillStyle = (col + row) % 2 === 0 ? palette.northPrimary : palette.northSecondary;
      } else {
        ctx.fillStyle = (col + row) % 2 === 0 ? palette.stoneA : palette.stoneB;
      }
      ctx.fillRect(x, y, tile, tile);
    }
  }

  if (theme.id === "elden") {
    // Gothic stone arches along the north wall
    ctx.fillStyle = palette.structureAccent;
    for (const archX of [48, 152, 256]) {
      ctx.fillRect(archX, 10, 72, 6);
      ctx.fillRect(archX, 16, 10, 36);
      ctx.fillRect(archX + 62, 16, 10, 36);
    }
  } else {
    // Temple north pillars
    ctx.fillStyle = palette.structureAccent;
    for (const pillarX of [84, 152, 224, 292]) {
      ctx.fillRect(pillarX, 14, 8, 38);
    }
  }

  // WorkStation stone pads
  ctx.fillStyle = palette.border;
  for (const slot of mapConfig.workSlots) {
    const sx = percentToCanvasX(slot.xPercent);
    const sy = percentToCanvasY(slot.yPercent);
    ctx.fillRect(sx - 12, sy - 6, 24, 12);
  }

  // Center landmark fallback: Keeper's Shrine (wukong) or Roundtable + Site of Grace (elden)
  const cx = percentToCanvasX(mapConfig.centerShrine.xPercent);
  const cy = percentToCanvasY(mapConfig.centerShrine.yPercent);
  ctx.fillStyle = palette.centerPedestal;
  if (theme.id === "elden") {
    ctx.fillRect(cx - 32, cy - 16, 64, 32);
    ctx.fillStyle = palette.border;
    ctx.fillRect(cx - 28, cy - 12, 56, 24);
  } else {
    ctx.fillRect(cx - 16, cy - 8, 32, 18);
  }
  ctx.fillStyle =
    !reducedMotion && shrinePulseFrame % 2 === 1
      ? palette.centerFlameBright
      : palette.centerFlameDim;
  ctx.fillRect(cx - 6, cy - 16, 12, 12);
}

function drawTransitionEffects(
  ctx: CanvasRenderingContext2D,
  summonFx: HTMLImageElement | null,
  effects: readonly ForgeCanvasTransitionEffect[],
  palette: SanctuaryCanvasPalette,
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
      ctx.fillStyle =
        frameIndex === 2
          ? `rgba(${palette.summonFxRgb}, 0.45)`
          : `rgba(${palette.summonFxRgb}, 0.25)`;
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
  palette: SanctuaryCanvasPalette,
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
    ctx.fillStyle = index % 2 === 0 ? palette.handoffDotPrimary : palette.handoffDotSecondary;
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
    ctx.fillStyle = palette.handoffDotSecondary;
    ctx.fillRect(scrollX + 3, scrollY + 5, 10, 6);
    ctx.fillStyle = palette.scrollSeal;
    ctx.fillRect(scrollX + 7, scrollY + 5, 2, 6);
  }
}

export function renderForgeRoomCanvas(
  ctx: CanvasRenderingContext2D,
  options: {
    readonly themeId?: SanctuaryThemeId;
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
  const {
    themeId = DEFAULT_SANCTUARY_THEME,
    images,
    effects,
    shrinePulseFrame,
    handoffArc,
    handoffProgress,
    reducedMotion,
  } = options;
  const theme = getSanctuaryTheme(themeId);
  ctx.imageSmoothingEnabled = false;

  if (isImageReady(images.baseMap)) {
    ctx.drawImage(images.baseMap, 0, 0, FORGE_CANVAS_WIDTH, FORGE_CANVAS_HEIGHT);
  } else {
    drawFallbackSanctuaryRoom(ctx, theme, shrinePulseFrame, reducedMotion);
  }

  // Subtle ambient shrine / Site of Grace glow at centerShrine
  const shrineX = percentToCanvasX(theme.mapConfig.centerShrine.xPercent);
  const shrineY = percentToCanvasY(theme.mapConfig.centerShrine.yPercent);
  const isPulseBright = !reducedMotion && shrinePulseFrame % 2 === 1;
  ctx.fillStyle = isPulseBright
    ? `rgba(${theme.canvasPalette.centerGlowRgb}, 0.12)`
    : `rgba(${theme.canvasPalette.centerGlowRgb}, 0.07)`;
  ctx.fillRect(shrineX - 28, shrineY - 22, 56, 40);

  if (effects.length > 0) {
    drawTransitionEffects(ctx, images.summonFx, effects, theme.canvasPalette);
  }

  if (handoffArc) {
    drawHandoffArc(
      ctx,
      images.scroll,
      handoffArc,
      handoffProgress,
      shrinePulseFrame,
      reducedMotion,
      theme.canvasPalette,
    );
  }
}
