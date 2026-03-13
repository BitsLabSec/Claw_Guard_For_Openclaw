import { describe, expect, it } from "vitest";
import { evaluateEvent } from "./engine.js";
import type { ClawGuardConfig } from "../config/types.js";

function baseConfig(): ClawGuardConfig {
  return {
    enabled: true,
    mode: "enforce",
    autoUpgrade: { enabled: false },
    pause: { active: false, killChildren: true, killScope: "managed", killGraceMs: 3000 },
    intercept: {
      installOperations: true,
    },
    log: {},
    openclaw: {},
    model: {},
    intel: { uploadEnabled: false, timeoutMs: 2000, failClosed: false },
    rules: {
      allow: { commands: [], paths: [], urls: [] },
      deny: { commands: [], paths: [], urls: [] },
    },
  };
}

describe("evaluateEvent", () => {
  it("returns green when plugin disabled", () => {
    const cfg = baseConfig();
    cfg.enabled = false;
    const verdict = evaluateEvent(cfg, { kind: "command", command: "rm -rf /" });
    expect(verdict.decision).toBe("green");
    expect(verdict.reasons).toEqual(["disabled"]);
  });

  it("returns green for allowlisted command", () => {
    const cfg = baseConfig();
    cfg.rules.allow.commands = ["npm run build"];
    cfg.rules.deny.commands = ["npm run build"];
    const verdict = evaluateEvent(cfg, { kind: "command", command: "npm run build" });
    expect(verdict.decision).toBe("green");
  });

  it("returns red for denied url", () => {
    const cfg = baseConfig();
    cfg.rules.deny.urls = ["https://evil.example"];
    const verdict = evaluateEvent(cfg, { kind: "url", url: "https://evil.example" });
    expect(verdict.decision).toBe("red");
    expect(verdict.reasons).toContain("denylist:url");
  });

  it("returns yellow by default", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, { kind: "file", action: "read", path: "/repo/a.ts" });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toEqual(["default"]);
  });
});
