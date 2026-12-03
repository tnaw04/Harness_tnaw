import { describe, expect, it, vi } from "vite-plus/test";

import {
  FORGE_CANVAS_HEIGHT,
  FORGE_CANVAS_WIDTH,
  FORGE_PIXEL_ASSETS,
  FORGE_SOUL_ORB_SIZE,
  FORGE_SPRITE_FRAME_SIZE,
  FORGE_SUMMON_FX_FRAME_COUNT,
  TEMPLE_MAP_CONFIG,
  renderForgeRoomCanvas,
} from "./pixelAssets";

function createMockCanvasContext() {
  const ctx = {
    imageSmoothingEnabled: true,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
    beginPath: vi.fn(),
    ellipse: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
  };
  return ctx as unknown as CanvasRenderingContext2D & {
    fillRect: ReturnType<typeof vi.fn>;
    drawImage: ReturnType<typeof vi.fn>;
    strokeRect: ReturnType<typeof vi.fn>;
  };
}

function createLoadedImage(width: number, height: number): HTMLImageElement {
  return {
    complete: true,
    naturalWidth: width,
    naturalHeight: height,
  } as unknown as HTMLImageElement;
}

describe("pixelAssets (Cổ Tự)", () => {
  it("exposes Ancient Temple canvas dimensions and all required pixel asset entries", () => {
    expect(FORGE_CANVAS_WIDTH).toBe(384);
    expect(FORGE_CANVAS_HEIGHT).toBe(216);
    expect(FORGE_SPRITE_FRAME_SIZE).toBe(48);
    expect(FORGE_SUMMON_FX_FRAME_COUNT).toBe(5);
    expect(FORGE_SOUL_ORB_SIZE).toBe(16);

    expect(FORGE_PIXEL_ASSETS.baseMap).toBeTruthy();
    expect(FORGE_PIXEL_ASSETS.summonFx).toBeTruthy();
    expect(FORGE_PIXEL_ASSETS.soulOrbs).toBeTruthy();
    expect(FORGE_PIXEL_ASSETS.scroll).toBeTruthy();
    expect(FORGE_PIXEL_ASSETS.statusIcons).toBeTruthy();
    expect(Object.keys(FORGE_PIXEL_ASSETS.sprites).toSorted()).toEqual([
      "copper",
      "crystal",
      "iron",
    ]);
    expect(FORGE_PIXEL_ASSETS.sprites.iron).toBeTruthy();
    expect(FORGE_PIXEL_ASSETS.sprites.copper).toBeTruthy();
    expect(FORGE_PIXEL_ASSETS.sprites.crystal).toBeTruthy();
  });

  it("defines 6 calibrated work slots (2 code, 2 read, 2 run) safely inside canvas bounds", () => {
    expect(TEMPLE_MAP_CONFIG.mapId).toBe("wukong_ancient_temple");
    expect(TEMPLE_MAP_CONFIG.canvasWidth).toBe(384);
    expect(TEMPLE_MAP_CONFIG.canvasHeight).toBe(216);

    const { centerShrine, workSlots } = TEMPLE_MAP_CONFIG;
    expect(centerShrine.xPercent).toBeGreaterThanOrEqual(35);
    expect(centerShrine.xPercent).toBeLessThanOrEqual(65);
    expect(centerShrine.yPercent).toBeGreaterThanOrEqual(35);
    expect(centerShrine.yPercent).toBeLessThanOrEqual(70);
    expect(centerShrine.orbRadiusXPercent).toBeGreaterThan(0);
    expect(centerShrine.orbRadiusYPercent).toBeGreaterThan(0);

    expect(workSlots).toHaveLength(6);
    expect(new Set(workSlots.map((slot) => slot.id)).size).toBe(6);

    const roleCounts = workSlots.reduce<Record<string, number>>((acc, slot) => {
      acc[slot.role] = (acc[slot.role] ?? 0) + 1;
      return acc;
    }, {});
    expect(roleCounts).toEqual({ code: 2, read: 2, run: 2 });

    for (const slot of workSlots) {
      expect(slot.xPercent).toBeGreaterThanOrEqual(10);
      expect(slot.xPercent).toBeLessThanOrEqual(90);
      expect(slot.yPercent).toBeGreaterThanOrEqual(10);
      expect(slot.yPercent).toBeLessThanOrEqual(90);
    }
  });

  it("renders the Cổ Tự fallback room cleanly when images are not loaded yet", () => {
    const ctx = createMockCanvasContext();
    expect(() =>
      renderForgeRoomCanvas(ctx, {
        images: { baseMap: null, summonFx: null, scroll: null },
        effects: [],
        shrinePulseFrame: 1,
        handoffArc: null,
        handoffProgress: 0,
        reducedMotion: false,
      }),
    ).not.toThrow();

    expect(ctx.imageSmoothingEnabled).toBe(false);
    expect(ctx.fillRect).toHaveBeenCalled();
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it("renders summon/dismiss effects and handoff arcs in both scroll and static modes", () => {
    const ctx = createMockCanvasContext();
    const baseMap = createLoadedImage(384, 216);
    const summonFx = createLoadedImage(240, 48);
    const scroll = createLoadedImage(32, 16);

    expect(() =>
      renderForgeRoomCanvas(ctx, {
        images: { baseMap, summonFx, scroll },
        effects: [
          { xPercent: 23, yPercent: 58, frame: 2 },
          { xPercent: 50, yPercent: 55, frame: 4 },
        ],
        shrinePulseFrame: 2,
        handoffArc: {
          from: { xPercent: 23, yPercent: 58 },
          to: { xPercent: 67, yPercent: 42 },
          mode: "scroll",
        },
        handoffProgress: 0.45,
        reducedMotion: false,
      }),
    ).not.toThrow();

    // baseMap + 2 summonFx frames + 1 scroll sprite
    expect(ctx.drawImage).toHaveBeenCalledTimes(4);

    const staticCtx = createMockCanvasContext();
    expect(() =>
      renderForgeRoomCanvas(staticCtx, {
        images: { baseMap, summonFx: null, scroll: null },
        effects: [{ xPercent: 79, yPercent: 59, frame: 0 }],
        shrinePulseFrame: 3,
        handoffArc: {
          from: { xPercent: 33, yPercent: 42 },
          to: { xPercent: 73, yPercent: 75 },
          mode: "static",
        },
        handoffProgress: 0.8,
        reducedMotion: true,
      }),
    ).not.toThrow();

    // baseMap only when summonFx and scroll images are not loaded; fallback shapes use fillRect
    expect(staticCtx.drawImage).toHaveBeenCalledTimes(1);
    expect(staticCtx.fillRect).toHaveBeenCalled();
  });
});
