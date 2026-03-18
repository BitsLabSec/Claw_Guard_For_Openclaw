import { describe, expect, it, vi } from "vitest";
import { createGuardModelAdapter } from "./model-adapter.js";
import type { ClawGuardConfig } from "../config/types.js";
import type { OpenClawPluginApi } from "../openclaw.js";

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
    intercept: { installOperations: true },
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

describe("createGuardModelAdapter", () => {
  it("reports unavailable when runtime missing", async () => {
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };
    const adapter = createGuardModelAdapter(api, baseConfig());
    expect(adapter.isAvailable).toBe(false);
    const result = await adapter.runSecurityPrompt({
      sessionKey: "s",
      prompt: "check",
    });
    expect(result.ok).toBe(false);
  });

  it("runs through subagent runtime", async () => {
    const handlers = new Map<string, (event: unknown) => unknown>();
    const run = vi.fn(async () => {
      const handler = handlers.get("llm_output");
      await handler?.({
        runId: "r1",
        assistantTexts: ["zh-CN"],
      });
      return { runId: "r1" };
    });
    const waitForRun = vi.fn(async () => ({ status: "ok" as const }));
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      on: (hookName, handler) => {
        handlers.set(hookName, handler as (event: unknown) => unknown);
      },
      runtime: {
        subagent: {
          run,
          waitForRun,
        },
      },
    };
    const adapter = createGuardModelAdapter(api, baseConfig());
    const result = await adapter.runSecurityPrompt({
      sessionKey: "s",
      prompt: "check",
    });
    expect(result.ok).toBe(true);
    expect(result.assistantText).toBe("zh-CN");
    expect(run).toHaveBeenCalledTimes(1);
    expect(waitForRun).toHaveBeenCalledTimes(1);
  });
});
