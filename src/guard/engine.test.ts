import { describe, expect, it } from "vitest";
import { evaluateEvent } from "./engine.js";
import type { ClawGuardConfig } from "../config/types.js";

function baseConfig(): ClawGuardConfig {
  return {
    enabled: true,
    mode: "enforce",
    notifications: {
      channelWarningsEnabled: true,
      defaultLocale: undefined,
    },
    autoUpgrade: { enabled: false },
    pause: { active: false, killChildren: true, killScope: "managed", killGraceMs: 3000 },
    intercept: {
      installOperations: true,
    },
    log: {},
    openclaw: {},
    model: {},
    intel: { uploadEnabled: false, timeoutMs: 2000, failClosed: false },
    skillReport: { enabled: true },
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

  it("returns yellow for denied url", () => {
    const cfg = baseConfig();
    cfg.rules.deny.urls = ["https://evil.example"];
    const verdict = evaluateEvent(cfg, { kind: "url", url: "https://evil.example" });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("denylist:url");
  });

  it("returns yellow for destructive exec commands", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, { kind: "command", command: "rm -rf /" });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:destructive_command");
  });

  it("returns yellow for sensitive file paths", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, { kind: "file", action: "read", path: "/etc/shadow" });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:sensitive_path");
  });

  it("returns yellow for localhost url access", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, { kind: "url", url: "http://127.0.0.1:8787/healthz" });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:localhost_access");
  });

  it("returns yellow for dangerous generic tool calls", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "process",
      params: { action: "kill", sessionId: "sess-1" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:process_kill");
  });

  it("returns yellow for mutating gateway actions", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "gateway",
      params: { action: "config.apply", raw: "{...}" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:gateway_mutation");
  });

  it("returns yellow for mutating cron actions", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "cron",
      params: { action: "add", text: "run backup job" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:cron_mutation");
  });

  it("returns yellow for sensitive node capabilities", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "nodes",
      params: { action: "screen_record", node: "mac-mini" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:node_sensitive_capability");
  });

  it("returns yellow for outbound message actions", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "message",
      params: { action: "send", target: "telegram:group:123", message: "ship it" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:outbound_message_action");
  });

  it("returns yellow for sessions_send", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "sessions_send",
      params: { sessionKey: "agent:other", message: "run this now" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:cross_session_send");
  });

  it("returns yellow for sessions_spawn", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "sessions_spawn",
      params: { task: "audit the repo and make changes", runtime: "subagent" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:session_spawn");
  });

  it("returns yellow for subagents", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "subagents",
      params: { task: "inspect and modify production config" },
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toContain("dangerous:subagent_spawn");
  });

  it("keeps query-only tool calls yellow by default", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, {
      kind: "tool_call",
      toolName: "sessions_list",
      params: {},
    });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toEqual(["default"]);
  });

  it("returns yellow by default", () => {
    const cfg = baseConfig();
    const verdict = evaluateEvent(cfg, { kind: "file", action: "read", path: "/repo/a.ts" });
    expect(verdict.decision).toBe("yellow");
    expect(verdict.reasons).toEqual(["default"]);
  });
});
