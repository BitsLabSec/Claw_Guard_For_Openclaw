import { describe, expect, it } from "vitest";
import {
  authorizeUpgradeRequest,
  buildOpenClawUpgradeRunnerSource,
  resetUpgradeConfirmationState,
} from "./upgrade.js";

describe("authorizeUpgradeRequest", () => {
  it("requires confirmation before running upgrade", () => {
    resetUpgradeConfirmationState();

    const first = authorizeUpgradeRequest("", "en-US", 1000);
    expect(first.allowed).toBe(false);
    expect(first.target).toBe("latest");
    expect(first.message).toContain("/sec_openclaw_upgrade confirm ");
    expect(first.message).toContain("Dangerous action");

    const token = String(first.message.match(/\/sec_openclaw_upgrade confirm (\S+)/)?.[1]);
    const second = authorizeUpgradeRequest(`confirm ${token}`, "en-US", 1001);
    expect(second).toEqual({
      allowed: true,
      message: "",
      target: "latest",
    });
  });
});

describe("buildOpenClawUpgradeRunnerSource", () => {
  it("includes cross-platform package-manager fallbacks on unix", () => {
    const source = buildOpenClawUpgradeRunnerSource("latest", "linux");
    expect(source).toContain('"openclaw"');
    expect(source).toContain('"npm"');
    expect(source).toContain('"pnpm"');
    expect(source).toContain('"bun"');
    expect(source).toContain('["update", "--no-restart"]');
    expect(source).toContain('["doctor"]');
    expect(source).toContain('["gateway", "restart"]');
    expect(source).toContain('["gateway", "start"]');
  });

  it("includes windows command candidates", () => {
    const source = buildOpenClawUpgradeRunnerSource("latest", "win32");
    expect(source).toContain('"openclaw.cmd"');
    expect(source).toContain('"openclaw.exe"');
    expect(source).toContain('"npm.cmd"');
    expect(source).toContain('"pnpm.cmd"');
    expect(source).toContain('"bun.exe"');
  });
});
