import { describe, expect, it } from "vite-plus/test";

import { toolIconAcceptsTint } from "./TimelineToolActivityIcon";

describe("toolIconAcceptsTint", () => {
  it("returns false for raster t3-code Harness mascot fallback so failed tool rows show the red X indicator", () => {
    expect(toolIconAcceptsTint(undefined, "t3-code")).toBe(false);
    expect(toolIconAcceptsTint(undefined, "terminal")).toBe(true);
    expect(
      toolIconAcceptsTint(
        { _tag: "themed-logo", logoUrl: "https://example.com/logo.png" },
        "globe",
      ),
    ).toBe(false);
  });
});
