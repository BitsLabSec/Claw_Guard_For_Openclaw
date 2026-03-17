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

describe("authorizeUninstallRequest", () => {
  it("requires a confirmation token before uninstall can proceed", () => {
    resetUninstallConfirmationState();

    const first = authorizeUninstallRequest("", 1000);
    expect(first.allowed).toBe(false);
    expect(first.message).toContain("/uninstall confirm ");

    const token = first.message.match(/\/uninstall confirm (\S+)/)?.[1];
    expect(token).toBeTruthy();

    const second = authorizeUninstallRequest(`confirm ${token}`, 1500);
    expect(second).toEqual({ allowed: true, message: "" });
  });

  it("rejects expired or invalid confirmation tokens", () => {
    resetUninstallConfirmationState();

    const first = authorizeUninstallRequest("", 2000);
    const token = first.message.match(/\/uninstall confirm (\S+)/)?.[1] ?? "";

    expect(authorizeUninstallRequest("confirm WRONG", 2500)).toEqual({
      allowed: false,
      message: "确认码错误。请使用最近一次 /uninstall 返回的确认码。",
    });

    expect(authorizeUninstallRequest(`confirm ${token}`, 2000 + 60_001)).toEqual({
      allowed: false,
      message: "确认码已过期。请重新执行 /uninstall 获取新的确认码。",
    });
  });
});
