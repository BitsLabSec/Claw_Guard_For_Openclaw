import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createOpenClawFileAccess } from "./openclaw-files.js";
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

describe("createOpenClawFileAccess", () => {
  it("uses runtime config loader", async () => {
    const loadConfig = vi.fn(async () => ({ ok: true }));
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      runtime: { config: { loadConfig } },
    };
    const access = createOpenClawFileAccess(api, baseConfig());
    const cfg = await access.loadConfig();
    expect(cfg).toEqual({ ok: true });
    expect(loadConfig).toHaveBeenCalledTimes(1);
  });

  it("reads log tail from configured log path", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-"));
    const logPath = path.join(tempDir, "gateway.log");
    await writeFile(logPath, "line-1\nline-2\nline-3", "utf8");
    const cfg = baseConfig();
    cfg.openclaw.logPath = logPath;
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };
    const access = createOpenClawFileAccess(api, cfg);
    const tail = await access.readLogTail(8);
    expect(tail).toContain("line-3");
  });

  it("writes config to configured path without runtime writer", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-"));
    const configPath = path.join(tempDir, "openclaw.json");
    const cfg = baseConfig();
    cfg.openclaw.configPath = configPath;
    const api: OpenClawPluginApi = {
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    };
    const access = createOpenClawFileAccess(api, cfg);
    await access.writeConfig({ plugins: { enabled: true } });
    const saved = await readFile(configPath, "utf8");
    expect(saved).toContain('"enabled": true');
  });
});
