// @effect-diagnostics nodeBuiltinImport:off -- Drives the shell installer and its extracted archive layout.
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

const packaging = NodePath.resolve(import.meta.dirname, "../packaging/linux-cli");

async function fixture(root: string) {
  const home = NodePath.join(root, "user's home");
  const dataHome = NodePath.join(root, "data home");
  const binDir = NodePath.join(home, ".local/bin");
  const archive = NodePath.join(root, "extracted archive");
  const launcher = NodePath.join(binDir, "harness");
  const t3 = NodePath.join(binDir, "t3");
  const env = { HOME: home, XDG_DATA_HOME: dataHome, PATH: "/usr/bin:/bin" };
  await NodeFSP.mkdir(binDir, { recursive: true });
  await NodeFSP.mkdir(archive);
  await NodeFSP.copyFile(
    NodePath.join(packaging, "install.sh"),
    NodePath.join(archive, "install.sh"),
  );
  await NodeFSP.copyFile(NodePath.join(packaging, "harness"), NodePath.join(archive, "harness"));
  await NodeFSP.writeFile(t3, "#!/bin/sh\necho existing t3\n", { mode: 0o755 });
  const writeRuntime = (version: string) =>
    NodeFSP.writeFile(
      NodePath.join(archive, "harness-runtime"),
      `#!/bin/sh\nprintf '%s\\n' '${version}' "$T3CODE_HOME" "$@"\n`,
      { mode: 0o755 },
    );
  await writeRuntime("first");
  return {
    archive,
    dataHome,
    env,
    launcher,
    t3,
    writeRuntime,
    install: () =>
      NodeChildProcess.spawnSync("/bin/sh", [NodePath.join(archive, "install.sh")], {
        env,
        encoding: "utf8",
      }),
  };
}

describe.skipIf(HostProcess.Platform.defaultValue() !== "linux")("Harness installer", () => {
  it("repoints a desktop link and upgrades independently of the existing t3 command", async () => {
    const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "harness-install-"));
    try {
      const { archive, dataHome, env, launcher, t3, writeRuntime, install } = await fixture(root);
      const profile = NodePath.join(dataHome, "harness-tnaw");
      const desktop = NodePath.join(profile, "bin/harness");
      const desktopContent =
        "#!/bin/sh\n# Written by Harness_tnaw: runs the desktop app's bundled harness CLI.\n";
      await NodeFSP.mkdir(NodePath.dirname(desktop), { recursive: true });
      await NodeFSP.writeFile(desktop, desktopContent, { mode: 0o755 });
      await NodeFSP.symlink(desktop, launcher);

      const first = install();
      expect(first.status, first.stderr).toBe(0);
      const firstTarget = await NodeFSP.realpath(launcher);
      expect(firstTarget).not.toBe(desktop);
      expect(await NodeFSP.readFile(desktop, "utf8")).toBe(desktopContent);
      expect(await NodeFSP.realpath(launcher)).not.toContain(archive);
      expect(NodeChildProcess.execFileSync(t3, { env, encoding: "utf8" })).toBe("existing t3\n");
      expect(
        NodeChildProcess.execFileSync(launcher, ["-p", "two words"], { env, encoding: "utf8" }),
      ).toBe("first\n\n__harness\n-p\ntwo words\n");

      await writeRuntime("second");
      await NodeFSP.appendFile(NodePath.join(archive, "harness"), "# Updated wrapper\n");
      const upgrade = install();
      expect(upgrade.status, upgrade.stderr).toBe(0);
      const explicitHome = NodePath.join(root, "explicit profile");
      expect(
        NodeChildProcess.execFileSync(launcher, ["--base-dir", "relative path"], {
          env: { ...env, T3CODE_HOME: explicitHome },
          encoding: "utf8",
        }),
      ).toBe(`second\n${explicitHome}\n__harness\n--base-dir\nrelative path\n`);
      expect(NodeChildProcess.execFileSync(firstTarget, { env, encoding: "utf8" })).toBe(
        "first\n\n__harness\n",
      );
    } finally {
      await NodeFSP.rm(root, { recursive: true, force: true });
    }
  });

  it.each(["regular file", "dangling link", "symlink to a foreign command"])(
    "preserves an existing %s",
    async (collision) => {
      const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "harness-install-"));
      try {
        const { launcher, install } = await fixture(root);
        const foreign = NodePath.join(root, "foreign");
        if (collision === "regular file") {
          await NodeFSP.writeFile(launcher, "existing harness");
        } else {
          if (collision !== "dangling link") await NodeFSP.writeFile(foreign, "foreign harness");
          await NodeFSP.symlink(foreign, launcher);
        }

        const result = install();
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(launcher);
        expect(
          collision === "regular file"
            ? await NodeFSP.readFile(launcher, "utf8")
            : await NodeFSP.readlink(launcher),
        ).toBe(collision === "regular file" ? "existing harness" : foreign);
      } finally {
        await NodeFSP.rm(root, { recursive: true, force: true });
      }
    },
  );
});
