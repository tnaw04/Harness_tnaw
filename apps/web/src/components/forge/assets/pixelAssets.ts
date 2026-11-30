import botCopperUrl from "./bot-copper.png";
import botCrystalUrl from "./bot-crystal.png";
import botIronUrl from "./bot-iron.png";
import scrollUrl from "./scroll.png";
import statusIconsUrl from "./status-icons.png";
import tilesetUrl from "./tileset.png";
import {
  FORGE_ROOM_TILE_COLS,
  FORGE_ROOM_TILE_ROWS,
  FORGE_TILE_SIZE,
  type ForgeActiveHandoffCue,
  type ForgeSpriteId,
  type PlacedForgeMember,
} from "../forgeSceneState";

const FORGE_PALETTE = {
  appBg: "#141316",
  stoneBg: "#24232B",
  borderAsh: "#52505D",
  ivoryText: "#F4EBDD",
  emberAmber: "#F2AC61",
  ironCyan: "#74D6D0",
  copperWarm: "#DE975F",
  crystalViolet: "#C6A2F4",
} as const;

export const FORGE_PIXEL_ASSETS = {
  tileset: tilesetUrl,
  scroll: scrollUrl,
  statusIcons: statusIconsUrl,
  sprites: {
    iron: botIronUrl,
    copper: botCopperUrl,
    crystal: botCrystalUrl,
  } satisfies Record<ForgeSpriteId, string>,
} as const;

export const FORGE_CANVAS_WIDTH = FORGE_ROOM_TILE_COLS * FORGE_TILE_SIZE;
export const FORGE_CANVAS_HEIGHT = FORGE_ROOM_TILE_ROWS * FORGE_TILE_SIZE;

interface LoadedForgeImages {
  readonly tileset: HTMLImageElement | null;
  readonly scroll: HTMLImageElement | null;
}

function drawTile(
  ctx: CanvasRenderingContext2D,
  tileset: HTMLImageElement,
  srcCol: number,
  srcRow: number,
  destCol: number,
  destRow: number,
): void {
  ctx.drawImage(
    tileset,
    srcCol * FORGE_TILE_SIZE,
    srcRow * FORGE_TILE_SIZE,
    FORGE_TILE_SIZE,
    FORGE_TILE_SIZE,
    destCol * FORGE_TILE_SIZE,
    destRow * FORGE_TILE_SIZE,
    FORGE_TILE_SIZE,
    FORGE_TILE_SIZE,
  );
}

function drawFallbackRoom(ctx: CanvasRenderingContext2D, emberFrame: number): void {
  ctx.fillStyle = FORGE_PALETTE.appBg;
  ctx.fillRect(0, 0, FORGE_CANVAS_WIDTH, FORGE_CANVAS_HEIGHT);

  for (let row = 0; row < FORGE_ROOM_TILE_ROWS; row += 1) {
    for (let col = 0; col < FORGE_ROOM_TILE_COLS; col += 1) {
      const x = col * FORGE_TILE_SIZE;
      const y = row * FORGE_TILE_SIZE;
      if (row < 3) {
        ctx.fillStyle = (col + row) % 2 === 0 ? "#1D1C23" : "#22202A";
      } else {
        ctx.fillStyle = (col + row) % 2 === 0 ? FORGE_PALETTE.stoneBg : "#292732";
      }
      ctx.fillRect(x, y, FORGE_TILE_SIZE, FORGE_TILE_SIZE);
      ctx.strokeStyle = "#19181F";
      ctx.strokeRect(x + 0.5, y + 0.5, FORGE_TILE_SIZE - 1, FORGE_TILE_SIZE - 1);
    }
  }

  // Central ember forge fallback glow
  ctx.fillStyle = emberFrame % 2 === 0 ? "#D97732" : FORGE_PALETTE.emberAmber;
  ctx.fillRect(8 * FORGE_TILE_SIZE + 4, 2 * FORGE_TILE_SIZE + 4, 40, 14);
}

export function renderForgeRoomCanvas(
  ctx: CanvasRenderingContext2D,
  options: {
    readonly images: LoadedForgeImages;
    readonly placed: readonly PlacedForgeMember[];
    readonly emberFrame: number;
    readonly activeHandoff: ForgeActiveHandoffCue | null;
    readonly handoffProgress: number;
    readonly reducedMotion: boolean;
  },
): void {
  const { images, placed, emberFrame, activeHandoff, handoffProgress, reducedMotion } = options;
  ctx.imageSmoothingEnabled = false;

  const tileset = images.tileset;
  if (!tileset || !tileset.complete || tileset.naturalWidth === 0) {
    drawFallbackRoom(ctx, emberFrame);
  } else {
    ctx.fillStyle = FORGE_PALETTE.appBg;
    ctx.fillRect(0, 0, FORGE_CANVAS_WIDTH, FORGE_CANVAS_HEIGHT);

    // Walls (rows 0..2) and stone floor grid (rows 3..11)
    for (let row = 0; row < FORGE_ROOM_TILE_ROWS; row += 1) {
      for (let col = 0; col < FORGE_ROOM_TILE_COLS; col += 1) {
        if (row === 0 || row === 1) {
          drawTile(ctx, tileset, 4, 0, col, row);
        } else if (row === 2) {
          drawTile(ctx, tileset, 5, 0, col, row);
        } else {
          const isDither = (col * 3 + row * 5) % 4 === 0;
          drawTile(ctx, tileset, isDither ? 1 : 0, 0, col, row);
        }
      }
    }

    // Moonlit Gothic arched windows
    drawTile(ctx, tileset, 6, 0, 2, 1);
    drawTile(ctx, tileset, 6, 0, 3, 1);
    drawTile(ctx, tileset, 6, 0, 16, 1);
    drawTile(ctx, tileset, 6, 0, 17, 1);

    // Wall sconces
    drawTile(ctx, tileset, 7, 0, 1, 2);
    drawTile(ctx, tileset, 7, 0, 18, 2);

    // Scribe rug beneath upper-right station
    for (let rugCol = 13; rugCol <= 16; rugCol += 1) {
      drawTile(ctx, tileset, 3, 1, rugCol, 5);
      drawTile(ctx, tileset, 3, 1, rugCol, 6);
    }

    // Floor grates & central brass gear inlay
    drawTile(ctx, tileset, 2, 0, 6, 10);
    drawTile(ctx, tileset, 2, 0, 12, 10);
    drawTile(ctx, tileset, 3, 0, 9, 6);
    drawTile(ctx, tileset, 3, 0, 10, 6);

    // Central ember forge hearth
    drawTile(ctx, tileset, 0, 1, 8, 1);
    drawTile(ctx, tileset, 0, 1, 9, 1);
    drawTile(ctx, tileset, 0, 1, 10, 1);
    const fireTileCol = !reducedMotion && emberFrame % 2 === 1 ? 2 : 1;
    drawTile(ctx, tileset, fireTileCol, 1, 8, 2);
    drawTile(ctx, tileset, fireTileCol, 1, 9, 2);
    drawTile(ctx, tileset, fireTileCol, 1, 10, 2);

    // Core workshop stations (always visible so the empty room reads as a forge)
    drawTile(ctx, tileset, 0, 2, 5, 7);
    drawTile(ctx, tileset, 1, 2, 14, 6);
    drawTile(ctx, tileset, 2, 2, 16, 9);

    // Extra alcove stations appear when occupied by additional team members
    for (const item of placed) {
      if (item.station.kind === "alcove") {
        drawTile(ctx, tileset, 3, 2, item.station.propCol, item.station.propRow);
      }
    }
  }

  // Warm ambient forge glow (pixel-stepped alpha rectangles)
  ctx.fillStyle = "rgba(242, 172, 97, 0.08)";
  ctx.fillRect(6 * FORGE_TILE_SIZE, 2 * FORGE_TILE_SIZE, 7 * FORGE_TILE_SIZE, 4 * FORGE_TILE_SIZE);
  ctx.fillStyle = "rgba(198, 162, 244, 0.06)";
  ctx.fillRect(14 * FORGE_TILE_SIZE, 8 * FORGE_TILE_SIZE, 4 * FORGE_TILE_SIZE, 3 * FORGE_TILE_SIZE);

  // Live confirmed handoff arc + glowing scroll
  if (activeHandoff && activeHandoff.fromStation && activeHandoff.toStation) {
    const startX = Math.round((activeHandoff.fromStation.leftPercent / 100) * FORGE_CANVAS_WIDTH);
    const startY =
      Math.round((activeHandoff.fromStation.topPercent / 100) * FORGE_CANVAS_HEIGHT) - 8;
    const endX = Math.round((activeHandoff.toStation.leftPercent / 100) * FORGE_CANVAS_WIDTH);
    const endY = Math.round((activeHandoff.toStation.topPercent / 100) * FORGE_CANVAS_HEIGHT) - 8;
    const ctrlX = Math.round((startX + endX) / 2);
    const ctrlY = Math.max(20, Math.min(startY, endY) - 34);

    // Dotted pixel arc
    const steps = 14;
    for (let index = 1; index < steps; index += 1) {
      const t = index / steps;
      const inv = 1 - t;
      const px = Math.round(inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX);
      const py = Math.round(inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY);
      ctx.fillStyle = index % 2 === 0 ? FORGE_PALETTE.emberAmber : FORGE_PALETTE.ivoryText;
      ctx.fillRect(px, py, 2, 2);
    }

    const t = activeHandoff.mode === "static" ? 0.5 : Math.min(1, Math.max(0, handoffProgress));
    const inv = 1 - t;
    const scrollX = Math.round(inv * inv * startX + 2 * inv * t * ctrlX + t * t * endX) - 8;
    const scrollY = Math.round(inv * inv * startY + 2 * inv * t * ctrlY + t * t * endY) - 8;

    const scrollImage = images.scroll;
    if (scrollImage && scrollImage.complete && scrollImage.naturalWidth > 0) {
      const scrollFrame = !reducedMotion && emberFrame % 2 === 1 ? 1 : 0;
      ctx.drawImage(scrollImage, scrollFrame * 16, 0, 16, 16, scrollX, scrollY, 16, 16);
    } else {
      ctx.fillStyle = FORGE_PALETTE.ivoryText;
      ctx.fillRect(scrollX + 3, scrollY + 5, 10, 6);
      ctx.fillStyle = FORGE_PALETTE.crystalViolet;
      ctx.fillRect(scrollX + 7, scrollY + 5, 2, 6);
    }
  }
}
