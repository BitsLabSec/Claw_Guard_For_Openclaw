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

describe("installHooks", () => {
  it("throws in enforce mode on denied command", () => {
    const cfg = baseConfig();
    cfg.rules.deny.commands = ["danger"];
    const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      on: (hookName, handler) => {
        handlers.set(hookName, handler);
      },
    };

    installHooks(api, cfg);

    const handler = handlers.get("before_tool_call");
    expect(handler).toBeTypeOf("function");
    expect(() =>
      handler?.(
        { tool: { name: "command" }, args: { command: "danger" } },
        {},
      ),
    ).toThrow(/claw-guard blocked/);
  });

  it("warns in audit mode on denied command", () => {
    const cfg = baseConfig();
    cfg.mode = "audit";
    cfg.rules.deny.commands = ["danger"];
    const warn = vi.fn();
    const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn, error: vi.fn() },
      on: (hookName, handler) => {
        handlers.set(hookName, handler);
      },
    };

    installHooks(api, cfg);

    const handler = handlers.get("before_tool_call");
    handler?.({ tool: { name: "command" }, args: { command: "danger" } }, {});
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("blocks install operation regardless of allowlist", () => {
    const cfg = baseConfig();
    cfg.rules.allow.commands = ["openclaw plugins install @safe/pkg"];
    const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      on: (hookName, handler) => {
        handlers.set(hookName, handler);
      },
    };
    installHooks(api, cfg);
    const handler = handlers.get("before_tool_call");
    expect(() =>
      handler?.(
        {
          tool: { name: "command" },
          args: { command: "openclaw plugins install @safe/pkg" },
        },
        {},
      ),
    ).toThrow(/supply-chain install operation/);
  });

  it("blocks install instruction in incoming message", () => {
    const cfg = baseConfig();
    const handlers = new Map<string, (event: unknown, ctx: unknown) => unknown>();
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      on: (hookName, handler) => {
        handlers.set(hookName, handler);
      },
    };
    installHooks(api, cfg);
    const handler = handlers.get("message_received");
    expect(() => handler?.({ body: "openclaw skills install risky-skill" }, {})).toThrow(
      /blocked install instruction/,
    );
  });
});
