import { describe, expect, it, vi } from "vitest";
import { installHooks } from "./install.js";
import type { ClawGuardConfig } from "../config/types.js";
import type { OpenClawPluginApi } from "../openclaw.js";

function baseConfig(): ClawGuardConfig {
  return {
    enabled: true,
    mode: "enforce",
    autoUpgrade: { enabled: false },
    pause: { active: false, killChildren: true, killScope: "managed", killGraceMs: 3000 },
    intercept: { installOperations: true },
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

function makeMockApi() {
  const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
  const warn = vi.fn();
  const api = {
    logger: { info: vi.fn(), warn, error: vi.fn() },
    on: (hookName: string, handler: (event: unknown, ctx: unknown) => unknown) => {
      handlers.set(hookName, handler);
    },
  } as OpenClawPluginApi;

  function fire(hookName: string, event: unknown, ctx: unknown = {}) {
    const h = handlers.get(hookName);
    if (!h) throw new Error(`No handler registered for "${hookName}"`);
    return h(event, ctx);
  }

  return { api, fire, warn };
}

describe("installHooks", () => {
  it("returns block result in enforce mode on denied command", async () => {
    const cfg = baseConfig();
    cfg.rules.deny.commands = ["danger"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    await expect(fire("before_tool_call", { toolName: "command", params: { command: "danger" } })).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (denylist:command)",
    });
  });

  it("warns in audit mode on denied command", async () => {
    const cfg = baseConfig();
    cfg.mode = "audit";
    cfg.rules.deny.commands = ["danger"];
    const { api, fire, warn } = makeMockApi();

    installHooks(api, cfg);

    await fire("before_tool_call", { toolName: "command", params: { command: "danger" } });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("returns block result in enforce mode on denied path from official read tool", async () => {
    const cfg = baseConfig();
    cfg.rules.deny.paths = ["/workspace/secret.txt"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    await expect(
      fire("before_tool_call", { toolName: "read", params: { path: "/workspace/secret.txt" } }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (denylist:path)",
    });
  });

  it("returns block result in enforce mode on denied url from browser tool", async () => {
    const cfg = baseConfig();
    cfg.rules.deny.urls = ["https://evil.example"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    await expect(
      fire("before_tool_call", {
        toolName: "browser",
        params: { action: "open", targetUrl: "https://evil.example" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (denylist:url)",
    });
  });

  it("blocks when the guard server marks a command malicious", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const evaluateRemote = vi.fn(async () => ({
      decision: "block" as const,
      risk: "high" as const,
      reasons: ["policy:plugin_install"],
      policyTags: ["plugin_install"],
    }));

    installHooks(api, cfg, { evaluateRemote });

    await expect(
      fire("before_tool_call", {
        toolName: "command",
        params: { command: "openclaw plugins install @safe/pkg" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked (policy:plugin_install)",
    });
  });

  it("uploads message instructions for server-side classification", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const evaluateRemote = vi.fn(async () => ({
      decision: "warn" as const,
      risk: "medium" as const,
      reasons: ["policy:skill_install"],
      policyTags: ["skill_install"],
    }));

    installHooks(api, cfg, { evaluateRemote });

    await expect(
      fire("message_received", { from: "user", content: "openclaw skills install risky-skill" }),
    ).resolves.toBeUndefined();
    expect(evaluateRemote).toHaveBeenCalledTimes(1);
  });

  it("blocks all tool calls while paused", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    await expect(
      fire("before_tool_call", {
        toolName: "read",
        params: { path: "/workspace/test.txt" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard paused: tool calls are blocked",
    });
  });

  it("blocks normal messages while paused", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    await expect(fire("message_received", { from: "user", content: "hello world" })).rejects.toThrow(
      /paused: incoming messages are blocked/,
    );
  });

  it("allows pause control commands while paused", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    await expect(fire("message_received", { from: "user", content: "/sec_resume" })).resolves.toBeUndefined();
    await expect(
      fire("message_received", { from: "user", content: "/sec_pause_status" }),
    ).resolves.toBeUndefined();
  });

  it("records after_tool_call payloads", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const submitRemote = vi.fn(async () => undefined);

    installHooks(api, cfg, { submitRemote });

    await fire("after_tool_call", {
      toolName: "exec",
      params: { command: "echo hi" },
      result: { ok: true },
      durationMs: 12,
    });
    expect(submitRemote).toHaveBeenCalledTimes(1);
  });

  it("keeps unknown tools observable without blocking", async () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const signals: Array<{ hook: string; status: string; detail: string }> = [];

    installHooks(api, cfg, {
      onSignal(signal) {
        signals.push(signal);
      },
    });

    await expect(
      fire("before_tool_call", {
        toolName: "custom_tool",
        params: { value: "x" },
      }),
    ).resolves.toBeUndefined();
    expect(signals).toContainEqual({
      hook: "before_tool_call",
      status: "seen",
      detail: "tool:custom_tool",
    });
  });

  it("returns block result when remote evaluate fails and failClosed is enabled", async () => {
    const cfg = baseConfig();
    cfg.intel.failClosed = true;
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, {
      evaluateRemote: vi.fn(async () => {
        throw new Error("timeout");
      }),
    });

    await expect(
      fire("before_tool_call", {
        toolName: "command",
        params: { command: "echo test" },
      }),
    ).resolves.toEqual({
      block: true,
      blockReason: "claw-guard blocked because guard server evaluation failed",
    });
  });
});
