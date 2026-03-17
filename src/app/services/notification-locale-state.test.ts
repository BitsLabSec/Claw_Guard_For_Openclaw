import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createNotificationLocaleState } from "./notification-locale-state.js";

describe("createNotificationLocaleState", () => {
  it("loads a persisted locale override from plugin state", async () => {
    const stateDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-locale-"));
    const statePath = path.join(stateDir, "notification-locale.json");
    await writeFile(
      statePath,
      `${JSON.stringify({ defaultLocale: "zh-CN", updatedAt: "2026-03-17T00:00:00.000Z" }, null, 2)}\n`,
      "utf8",
    );

    const state = createNotificationLocaleState({
      initialLocale: undefined,
      resolveStatePath: async () => statePath,
    });

    await expect(state.getPreferredLocale()).resolves.toBe("zh-CN");
  });

  it("persists auto mode as an explicit null override", async () => {
    const stateDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-locale-"));
    const statePath = path.join(stateDir, "notification-locale.json");
    const onChange = vi.fn();
    const state = createNotificationLocaleState({
      initialLocale: "ja-JP",
      resolveStatePath: async () => statePath,
      onChange,
    });

    await expect(state.setPreferredLocale(undefined)).resolves.toEqual({ locale: null });
    await expect(state.getPreferredLocale()).resolves.toBeUndefined();
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });
});
