// @effect-diagnostics nodeBuiltinImport:off - inspects real static brand asset files on disk.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { describe, expect, it } from "vite-plus/test";

const WEB_ROOT = NodePath.resolve(NodeURL.fileURLToPath(new URL("../..", import.meta.url)));
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_MASCOT_PNG_BYTES = 16_384;

function readPngHeader(relativePath: string) {
  const fullPath = NodePath.join(WEB_ROOT, relativePath);
  const bytes = NodeFS.readFileSync(fullPath);
  expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
  return {
    byteLength: bytes.byteLength,
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes.readUInt8(25),
  };
}

describe("Harness_tnaw mascot brand assets", () => {
  it("ships compact RGBA PNG renditions at 64x64 for UI and 128x128 for the boot shell", () => {
    const uiMascot = readPngHeader("src/assets/harness-mascot-64.png");
    expect(uiMascot.width).toBe(64);
    expect(uiMascot.height).toBe(64);
    expect(uiMascot.colorType).toBe(6);
    expect(uiMascot.byteLength).toBeLessThanOrEqual(MAX_MASCOT_PNG_BYTES);

    const bootMascot = readPngHeader("public/harness-mascot.png");
    expect(bootMascot.width).toBe(128);
    expect(bootMascot.height).toBe(128);
    expect(bootMascot.colorType).toBe(6);
    expect(bootMascot.byteLength).toBeLessThanOrEqual(MAX_MASCOT_PNG_BYTES);
  });

  it("renders the pixelated Harness_tnaw starfish mascot on the HTML boot shell", () => {
    const html = NodeFS.readFileSync(NodePath.join(WEB_ROOT, "index.html"), "utf8");
    expect(html).toContain(
      '<img id="boot-shell-logo" src="/harness-mascot.png" alt="Harness_tnaw" />',
    );
    expect(html).toMatch(/#boot-shell-logo\s*\{[^}]*image-rendering:\s*pixelated;/s);
  });
});
