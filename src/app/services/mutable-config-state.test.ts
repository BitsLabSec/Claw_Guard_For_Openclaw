import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ClawGuardConfig } from "../../config/types.js";
import { createMutableConfigState } from "./mutable-config-state.js";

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

describe("createMutableConfigState", () => {
  it("persists mutable dashboard config into plugin state", async () => {
    const stateDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-config-"));
    const cfg = baseConfig();
    const state = createMutableConfigState({
      cfg,
      resolveStatePath: () => path.join(stateDir, "mutable-config.json"),
    });

    await expect(
      state.applyDashboardConfigUpdate({
        enabled: false,
        mode: "standard",
        autoUpgrade: { enabled: true, dailyTime: "03:30" },
        pause: { active: true, killChildren: false, killScope: "descendants", killGraceMs: 4500 },
        intercept: { installOperations: false },
        intel: { uploadEnabled: true, failClosed: true },
      }),
    ).resolves.toBe(cfg);

    expect(cfg).toMatchObject({
      enabled: false,
      mode: "standard",
      autoUpgrade: { enabled: true, dailyTime: "03:30" },
      pause: { active: true, killChildren: false, killScope: "descendants", killGraceMs: 4500 },
      intercept: { installOperations: false },
      intel: { uploadEnabled: true, failClosed: true },
    });
  });
});
