import { describe, expect, it, vi } from "vite-plus/test";

import {
  FORGE_CANVAS_HEIGHT,
  FORGE_CANVAS_WIDTH,
  FORGE_PIXEL_ASSETS,
  FORGE_SOUL_ORB_SIZE,
  FORGE_SPRITE_FRAME_SIZE,
  FORGE_SUMMON_FX_FRAME_COUNT,
  ROUNDTABLE_MAP_CONFIG,
  SANCTUARY_THEMES,
  TEMPLE_MAP_CONFIG,
  getSanctuaryTheme,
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

  it("registers both wukong and elden sanctuary themes with distinct assets and shared neutral sheets", () => {
    expect(Object.keys(SANCTUARY_THEMES).toSorted()).toEqual(["elden", "wukong"]);
    const wukong = getSanctuaryTheme("wukong");
    const elden = getSanctuaryTheme("elden");

    expect(wukong.id).toBe("wukong");
    expect(elden.id).toBe("elden");
    expect(wukong.mapConfig).toBe(TEMPLE_MAP_CONFIG);
    expect(wukong.assets).toBe(FORGE_PIXEL_ASSETS);
    expect(elden.mapConfig).toBe(ROUNDTABLE_MAP_CONFIG);

    expect(elden.assets.baseMap).toBeTruthy();
    expect(elden.assets.baseMap).not.toBe(wukong.assets.baseMap);
    expect(elden.assets.summonFx).toBeTruthy();
    expect(elden.assets.summonFx).not.toBe(wukong.assets.summonFx);
    expect(elden.assets.soulOrbs).toBeTruthy();
    expect(elden.assets.soulOrbs).not.toBe(wukong.assets.soulOrbs);
    expect(elden.assets.sprites.iron).not.toBe(wukong.assets.sprites.iron);
    expect(elden.assets.sprites.copper).not.toBe(wukong.assets.sprites.copper);
    expect(elden.assets.sprites.crystal).not.toBe(wukong.assets.sprites.crystal);
    expect(elden.assets.scroll).toBe(wukong.assets.scroll);
    expect(elden.assets.statusIcons).toBe(wukong.assets.statusIcons);

    expect(elden.soulOrbAccents).toEqual({
      attention: "#F0C46A",
      waiting: "#63B8FF",
      error: "#E05A52",
    });
  });

  it("defines 6 calibrated Roundtable Hold work slots safely inside canvas bounds and clear of centerShrine", () => {
    expect(ROUNDTABLE_MAP_CONFIG.mapId).toBe("elden_roundtable_hold");
    expect(ROUNDTABLE_MAP_CONFIG.canvasWidth).toBe(384);
    expect(ROUNDTABLE_MAP_CONFIG.canvasHeight).toBe(216);

    const { centerShrine, workSlots } = ROUNDTABLE_MAP_CONFIG;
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
      expect(
        Math.hypot(slot.xPercent - centerShrine.xPercent, slot.yPercent - centerShrine.yPercent),
      ).toBeGreaterThanOrEqual(14);
    }
  });

  it("renders Elden Roundtable Hold fallback room with distinct Gothic palette and draws loaded assets cleanly", () => {
    const wukongFills: string[] = [];
    const eldenFills: string[] = [];

    const makeRecordingCtx = (fills: string[]) => {
      let currentFill = "";
      return {
        imageSmoothingEnabled: true,
        get fillStyle() {
          return currentFill;
        },
        set fillStyle(value: string) {
          currentFill = value;
        },
        strokeStyle: "",
        lineWidth: 1,
        fillRect: vi.fn(() => {
          fills.push(currentFill);
        }),
        strokeRect: vi.fn(),
        drawImage: vi.fn(),
        beginPath: vi.fn(),
        ellipse: vi.fn(),
        stroke: vi.fn(),
        fill: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
      } as unknown as CanvasRenderingContext2D & {
        fillRect: ReturnType<typeof vi.fn>;
        drawImage: ReturnType<typeof vi.fn>;
      };
    };

    const wukongCtx = makeRecordingCtx(wukongFills);
    const eldenCtx = makeRecordingCtx(eldenFills);

    renderForgeRoomCanvas(wukongCtx, {
      themeId: "wukong",
      images: { baseMap: null, summonFx: null, scroll: null },
      effects: [],
      shrinePulseFrame: 1,
      handoffArc: null,
      handoffProgress: 0,
      reducedMotion: false,
    });
    renderForgeRoomCanvas(eldenCtx, {
      themeId: "elden",
      images: { baseMap: null, summonFx: null, scroll: null },
      effects: [],
      shrinePulseFrame: 1,
      handoffArc: null,
      handoffProgress: 0,
      reducedMotion: false,
    });

    expect(eldenCtx.imageSmoothingEnabled).toBe(false);
    expect(eldenCtx.drawImage).not.toHaveBeenCalled();
    expect(eldenFills).toContain("#111419");
    expect(eldenFills).toContain("#F0C46A");
    expect(eldenFills).not.toEqual(wukongFills);

    const loadedCtx = createMockCanvasContext();
    renderForgeRoomCanvas(loadedCtx, {
      themeId: "elden",
      images: {
        baseMap: createLoadedImage(384, 216),
        summonFx: createLoadedImage(240, 48),
        scroll: createLoadedImage(32, 16),
      },
      effects: [{ xPercent: 22, yPercent: 55, frame: 2 }],
      shrinePulseFrame: 1,
      handoffArc: {
        from: { xPercent: 22, yPercent: 55 },
        to: { xPercent: 83, yPercent: 55 },
        mode: "scroll",
      },
      handoffProgress: 0.5,
      reducedMotion: false,
    });

    expect(loadedCtx.drawImage).toHaveBeenCalledTimes(3);
  });
});
