import { describe, expect, it } from "vitest";
import {
  authorizeUninstallRequest,
  buildOpenClawUninstallRunnerSource,
  resetUninstallConfirmationState,
} from "./uninstall.js";

describe("buildOpenClawUninstallRunnerSource", () => {
  it("uses the official uninstall command before removing the CLI", () => {
    const script = buildOpenClawUninstallRunnerSource("linux");

    expect(script).toContain('run(nodePath, [entryPath, "uninstall", "--all", "--yes", "--non-interactive"])');
    expect(script).toContain('tryRun(cliCandidates, ["uninstall", "--all", "--yes", "--non-interactive"])');
    expect(script).toContain('"label":"npm"');
    expect(script).toContain('"label":"pnpm"');
    expect(script).toContain('"label":"bun"');
  });

  it("stops lingering gateway processes after the official uninstall", () => {
    const script = buildOpenClawUninstallRunnerSource("darwin");

    expect(script).toContain("function listLingeringGatewayPids()");
    expect(script).toContain('run("kill", ["-TERM", String(pid)])');
    expect(script).toContain("Stopping lingering OpenClaw gateway processes:");
  });

  it("only removes package-manager installs automatically", () => {
    const script = buildOpenClawUninstallRunnerSource("linux");

    expect(script).toContain("function inspectCliInstall()");
    expect(script).toContain("removableByPackageManager");
    expect(script).toContain("CLI removal skipped because the executable does not look like a package-manager global install.");
  });

  it("includes Windows command candidates", () => {
    const script = buildOpenClawUninstallRunnerSource("win32");

    expect(script).toContain("openclaw.cmd");
    expect(script).toContain("npm.cmd");
    expect(script).toContain("pnpm.cmd");
    expect(script).toContain("bun.exe");
    expect(script).toContain('run("taskkill", ["/PID", String(pid), "/T", "/F"])');
  });

  it("does not rely on shell-specific gateway teardown", () => {
    const script = buildOpenClawUninstallRunnerSource("darwin");

    expect(script).not.toContain("/bin/bash");
    expect(script).not.toContain("launchctl submit");
    expect(script).not.toContain("openclaw gateway stop");
    expect(script).not.toContain("openclaw gateway uninstall");
  });
});

describe("authorizeUninstallRequest", () => {
  it("requires a confirmation token before uninstall can proceed", () => {
    resetUninstallConfirmationState();

    const first = authorizeUninstallRequest("", 1000);
    expect(first.allowed).toBe(false);
    expect(first.mode).toBe("confirm");
    expect(first).toHaveProperty("token");

    const token = first.allowed ? undefined : first.mode === "confirm" ? first.token : undefined;
    expect(token).toBeTruthy();

    const second = authorizeUninstallRequest(`confirm ${token}`, 1500);
    expect(second).toEqual({ allowed: true, mode: "allowed" });
  });

  it("rejects expired or invalid confirmation tokens", () => {
    resetUninstallConfirmationState();

    const first = authorizeUninstallRequest("", 2000);
    const token = !first.allowed && first.mode === "confirm" ? first.token : "";

    expect(authorizeUninstallRequest("confirm WRONG", 2500)).toEqual({
      allowed: false,
      mode: "invalid_token",
    });

    expect(authorizeUninstallRequest(`confirm ${token}`, 2000 + 60_001)).toEqual({
      allowed: false,
      mode: "expired",
    });
  });
});
