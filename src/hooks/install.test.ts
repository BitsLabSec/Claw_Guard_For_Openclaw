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
    intercept: {
      installOperations: true,
    },
    log: {},
    openclaw: {},
    model: {},
    intel: { uploadEnabled: false },
    rules: {
      allow: { commands: [], paths: [], urls: [] },
      deny: { commands: [], paths: [], urls: [] },
    },
  };
}

/**
 * Build a minimal mock OpenClawPluginApi that captures registered hook handlers
 * by name, then exposes them via `fire()` for test assertions.
 *
 * Using `as OpenClawPluginApi` lets us bypass the overload signature strictness
 * inside the mock so that tests remain clear and readable.
 */
function makeMockApi() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handlers = new Map<string, (event: any, ctx: any) => unknown>();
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
  it("throws in enforce mode on denied command", () => {
    const cfg = baseConfig();
    cfg.rules.deny.commands = ["danger"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    expect(() =>
      fire("before_tool_call", { toolName: "command", params: { command: "danger" } }),
    ).toThrow(/claw-guard blocked/);
  });

  it("warns in audit mode on denied command", () => {
    const cfg = baseConfig();
    cfg.mode = "audit";
    cfg.rules.deny.commands = ["danger"];
    const { api, fire, warn } = makeMockApi();

    installHooks(api, cfg);

    fire("before_tool_call", { toolName: "command", params: { command: "danger" } });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("throws in enforce mode on denied path from official read tool", () => {
    const cfg = baseConfig();
    cfg.rules.deny.paths = ["/workspace/secret.txt"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    expect(() =>
      fire("before_tool_call", { toolName: "read", params: { path: "/workspace/secret.txt" } }),
    ).toThrow(/claw-guard blocked/);
  });

  it("throws in enforce mode on denied url from browser tool", () => {
    const cfg = baseConfig();
    cfg.rules.deny.urls = ["https://evil.example"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    expect(() =>
      fire("before_tool_call", {
        toolName: "browser",
        params: { action: "open", targetUrl: "https://evil.example" },
      }),
    ).toThrow(/claw-guard blocked/);
  });

  it("blocks install operation regardless of allowlist", () => {
    const cfg = baseConfig();
    cfg.rules.allow.commands = ["openclaw plugins install @safe/pkg"];
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    expect(() =>
      fire("before_tool_call", {
        toolName: "command",
        params: { command: "openclaw plugins install @safe/pkg" },
      }),
    ).toThrow(/supply-chain install operation/);
  });

  it("blocks install operation from bash alias", () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    expect(() =>
      fire("before_tool_call", {
        toolName: "Bash",
        params: { command: "npm install unsafe-package" },
      }),
    ).toThrow(/supply-chain install operation/);
  });

  it("blocks install instruction in incoming message", () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    expect(() =>
      fire("message_received", { from: "user", content: "openclaw skills install risky-skill" }),
    ).toThrow(/blocked install instruction/);
  });

  it("blocks all tool calls while paused", () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    expect(() =>
      fire("before_tool_call", {
        toolName: "read",
        params: { path: "/workspace/test.txt" },
      }),
    ).toThrow(/paused: tool calls are blocked/);
  });

  it("blocks normal messages while paused", () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    expect(() =>
      fire("message_received", { from: "user", content: "hello world" }),
    ).toThrow(/paused: incoming messages are blocked/);
  });

  it("allows pause control commands while paused", () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg, { isPaused: () => true });

    expect(() =>
      fire("message_received", { from: "user", content: "/sec_resume" }),
    ).not.toThrow();
    expect(() =>
      fire("message_received", { from: "user", content: "/sec_pause_status" }),
    ).not.toThrow();
  });

  it("keeps unknown tools observable without blocking", () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();
    const signals: Array<{ hook: string; status: string; detail: string }> = [];

    installHooks(api, cfg, {
      onSignal(signal) {
        signals.push(signal);
      },
    });

    expect(() =>
      fire("before_tool_call", {
        toolName: "custom_tool",
        params: { value: "x" },
      }),
    ).not.toThrow();
    expect(signals).toContainEqual({
      hook: "before_tool_call",
      status: "seen",
      detail: "tool:custom_tool",
    });
  });
});
