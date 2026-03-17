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

  it("tracks update status through the state file", async () => {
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
      launchUpgrade: vi.fn(async () => ({
        ok: true,
        target: "latest",
        message: "started",
      })),
    });

    await controller.runNow();

    expect(checkForOpenClawUpdate).toHaveBeenCalledTimes(1);
  });
});
