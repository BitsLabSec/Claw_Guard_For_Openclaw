import { describe, expect, it, vi } from "vitest";
import { installHooks } from "./install.js";
import type { ClawGuardConfig } from "../config/types.js";
import type { OpenClawPluginApi } from "../openclaw.js";

function baseConfig(): ClawGuardConfig {
  return {
    enabled: true,
    mode: "enforce",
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

  it("blocks install instruction in incoming message", () => {
    const cfg = baseConfig();
    const { api, fire } = makeMockApi();

    installHooks(api, cfg);

    expect(() =>
      fire("message_received", { from: "user", content: "openclaw skills install risky-skill" }),
    ).toThrow(/blocked install instruction/);
  });
});
