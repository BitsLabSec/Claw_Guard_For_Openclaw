import { describe, expect, it } from "vitest";
import { buildOpenClawUninstallRunnerSource } from "./uninstall.js";

describe("buildOpenClawUninstallRunnerSource", () => {
  it("uses the official uninstall command before removing the CLI", () => {
    const script = buildOpenClawUninstallRunnerSource("linux");

    expect(script).toContain('run(nodePath, [entryPath, "uninstall", "--all", "--yes", "--non-interactive"])');
    expect(script).toContain('tryRun(cliCandidates, ["uninstall", "--all", "--yes", "--non-interactive"])');
    expect(script).toContain('"label":"npm"');
    expect(script).toContain('"label":"pnpm"');
    expect(script).toContain('"label":"bun"');
  });

  it("includes Windows command candidates", () => {
    const script = buildOpenClawUninstallRunnerSource("win32");

    expect(script).toContain("openclaw.cmd");
    expect(script).toContain("npm.cmd");
    expect(script).toContain("pnpm.cmd");
    expect(script).toContain("bun.exe");
  });

  it("does not rely on shell-specific gateway teardown", () => {
    const script = buildOpenClawUninstallRunnerSource("darwin");

    expect(script).not.toContain("/bin/bash");
    expect(script).not.toContain("launchctl submit");
    expect(script).not.toContain("openclaw gateway stop");
    expect(script).not.toContain("openclaw gateway uninstall");
  });
});
