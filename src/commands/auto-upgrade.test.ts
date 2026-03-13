import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { checkForOpenClawUpdate } = vi.hoisted(() => ({
  checkForOpenClawUpdate: vi.fn(
    async (): Promise<{
      ok: boolean;
      available: boolean;
      latestVersion: string | null;
      installKind: "package" | "git" | "unknown";
      channel: string | null;
      error?: string;
    }> => ({
      ok: true,
      available: false,
      latestVersion: null,
      installKind: "package",
      channel: "stable",
    }),
  ),
}));

vi.mock("./auto-upgrade-check.js", () => ({
  checkForOpenClawUpdate,
}));

import { createAutoUpgradeController } from "./auto-upgrade.js";

describe("createAutoUpgradeController", () => {
  beforeEach(() => {
    checkForOpenClawUpdate.mockReset();
    checkForOpenClawUpdate.mockResolvedValue({
      ok: true,
      available: false,
      latestVersion: null,
      installKind: "package",
      channel: "stable",
    });
  });

  it("enables daily schedule through command", async () => {
    let cfg: { enabled: boolean; dailyTime?: string } = {
      enabled: false,
    };
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-auto-upgrade-"));
    const controller = createAutoUpgradeController({
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      getConfig: () => cfg,
      setConfig: async (next) => {
        cfg = { ...next };
      },
      resolveStatePath: async () => path.join(tempDir, "auto-upgrade.json"),
      isPaused: () => false,
      launchUpgrade: vi.fn(async () => ({ ok: true, target: "latest", message: "started" })),
    });

    const text = await controller.runCommand("on 03:30");
    expect(text).toContain('"enabled": true');
    expect(cfg).toEqual({
      enabled: true,
      dailyTime: "03:30",
    });
  });

  it("launches upgrade when update is available", async () => {
    checkForOpenClawUpdate.mockResolvedValueOnce({
      ok: true,
      available: true,
      latestVersion: "9.9.9",
      installKind: "package",
      channel: "stable",
    });
    const launchUpgrade = vi.fn(async () => ({
      ok: true,
      target: "latest",
      message: "started",
    }));
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-auto-upgrade-"));
    const controller = createAutoUpgradeController({
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      getConfig: () => ({
        enabled: true,
        dailyTime: "03:30",
      }),
      setConfig: vi.fn(async () => undefined),
      resolveStatePath: async () => path.join(tempDir, "auto-upgrade.json"),
      isPaused: () => false,
      launchUpgrade,
    });

    await controller.runNow();

    expect(checkForOpenClawUpdate).toHaveBeenCalledTimes(1);
    expect(launchUpgrade).toHaveBeenCalledWith("latest");
    const status = await controller.runCommand("status");
    expect(status).toContain('"lastResult": "update_started"');
    expect(status).toContain('"lastAvailableVersion": "9.9.9"');
  });

  it("does not launch upgrade when already up to date", async () => {
    const launchUpgrade = vi.fn(async () => ({
      ok: true,
      target: "latest",
      message: "started",
    }));
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-auto-upgrade-"));
    const controller = createAutoUpgradeController({
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
      getConfig: () => ({
        enabled: true,
        dailyTime: "03:30",
      }),
      setConfig: vi.fn(async () => undefined),
      resolveStatePath: async () => path.join(tempDir, "auto-upgrade.json"),
      isPaused: () => false,
      launchUpgrade,
    });

    await controller.runNow();

    expect(checkForOpenClawUpdate).toHaveBeenCalledTimes(1);
    expect(launchUpgrade).not.toHaveBeenCalled();
    const status = await controller.runCommand("status");
    expect(status).toContain('"lastResult": "up_to_date"');
  });
});
