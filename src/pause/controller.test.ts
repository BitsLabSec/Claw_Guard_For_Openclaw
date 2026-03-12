import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyEmergencyPause,
  applyEmergencyResume,
  clearPauseSnapshot,
  dispatchEmergencySignal,
  readPauseSnapshot,
  resolveEmergencySignal,
  writePauseSnapshot,
} from "./controller.js";

describe("applyEmergencyPause", () => {
  it("disables channel and cron switches while recording snapshot", () => {
    const config = {
      channels: {
        defaults: { enabled: true },
        modelByChannel: { telegram: "gpt-4o-mini" },
        telegram: { enabled: true, token: "abc" },
        slack: { token: "s-1" },
        custom: { enabled: "yes", extra: 1 },
      },
      cron: { enabled: true, timezone: "UTC" },
      plugins: { entries: { "claw-guard": { config: {} } } },
    };

    const result = applyEmergencyPause(config);

    expect(result.nextConfig.channels).toMatchObject({
      defaults: { enabled: true },
      modelByChannel: { telegram: "gpt-4o-mini" },
      telegram: { enabled: false },
      slack: { enabled: false },
      custom: { enabled: false },
    });
    expect(result.nextConfig.cron).toMatchObject({ enabled: false });
    expect(result.nextConfig.plugins).toMatchObject({
      entries: { "claw-guard": { config: { pause: { active: true } } } },
    });
    expect(result.snapshot.channels.telegram).toEqual({ hadEnabled: true, enabledValue: true });
    expect(result.snapshot.channels.slack).toEqual({ hadEnabled: false });
    expect(result.snapshot.channels.custom).toEqual({ hadEnabled: true, enabledValue: "yes" });
    expect(result.snapshot.cron).toEqual({
      existed: true,
      state: { hadEnabled: true, enabledValue: true },
    });
    expect(result.pausedChannels).toEqual(["telegram", "slack", "custom"]);
  });

  it("creates cron switch when cron config is missing", () => {
    const result = applyEmergencyPause({
      channels: {
        telegram: { enabled: true },
      },
      plugins: { entries: { "claw-guard": { config: {} } } },
    });

    expect(result.nextConfig.cron).toEqual({ enabled: false });
    expect(result.snapshot.cron).toEqual({
      existed: false,
      state: { hadEnabled: false },
    });
  });
});

describe("applyEmergencyResume", () => {
  it("restores exact pre-pause channel and cron states", () => {
    const source = {
      channels: {
        telegram: { enabled: true, token: "abc" },
        slack: { token: "s-1" },
      },
      cron: { enabled: true, timezone: "UTC" },
      plugins: { entries: { "claw-guard": { config: {} } } },
    };

    const paused = applyEmergencyPause(source);
    const resumed = applyEmergencyResume(paused.nextConfig, paused.snapshot);
    const channels = resumed.nextConfig.channels as Record<string, Record<string, unknown>>;

    expect(channels).toMatchObject({
      telegram: { enabled: true, token: "abc" },
      slack: { token: "s-1" },
    });
    expect("enabled" in channels.slack).toBe(false);
    expect(resumed.nextConfig.cron).toMatchObject({ enabled: true, timezone: "UTC" });
    expect(resumed.nextConfig.plugins).toMatchObject({
      entries: { "claw-guard": { config: { pause: { active: false } } } },
    });
    expect(resumed.restoredChannels).toEqual(["telegram", "slack"]);
  });
});

describe("pause snapshot storage", () => {
  it("reads and clears snapshot files", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-pause-"));
    const snapshotPath = path.join(tempDir, "pause-snapshot.json");
    const paused = applyEmergencyPause({
      channels: { telegram: { enabled: true } },
      cron: { enabled: true },
      plugins: { entries: { "claw-guard": { config: {} } } },
    });

    await writePauseSnapshot(snapshotPath, paused.snapshot);
    const loaded = await readPauseSnapshot(snapshotPath);
    expect(loaded).not.toBeNull();
    expect(loaded?.channels.telegram).toEqual({ hadEnabled: true, enabledValue: true });

    await clearPauseSnapshot(snapshotPath);
    const afterClear = await readPauseSnapshot(snapshotPath);
    expect(afterClear).toBeNull();
  });

  it("returns null when snapshot is missing or invalid", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-pause-"));
    const missingPath = path.join(tempDir, "missing.json");
    expect(await readPauseSnapshot(missingPath)).toBeNull();

    const invalidPath = path.join(tempDir, "invalid.json");
    await writeFile(invalidPath, "{ not-json }", "utf8");
    expect(await readPauseSnapshot(invalidPath)).toBeNull();
  });
});

describe("emergency signal selection and dispatch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("selects SIGTERM when commands.restart is disabled", () => {
    expect(resolveEmergencySignal({ commands: { restart: false } })).toBe("SIGTERM");
    expect(resolveEmergencySignal({ commands: { restart: true } })).toBe("SIGUSR1");
    expect(resolveEmergencySignal({})).toBe("SIGUSR1");
  });

  it("emits signal in-process when listener exists", () => {
    const listenerCountSpy = vi.spyOn(process, "listenerCount").mockReturnValue(1);
    const killSpy = vi.spyOn(process, "kill").mockImplementation(() => true);

    const dispatched = dispatchEmergencySignal("SIGUSR1");

    expect(dispatched).toBe("emit");
    expect(listenerCountSpy).toHaveBeenCalledWith("SIGUSR1");
    expect(killSpy).not.toHaveBeenCalled();
  });

  it("sends process signal when listener is absent", () => {
    const listenerCountSpy = vi.spyOn(process, "listenerCount").mockReturnValue(0);
    const killSpy = vi.spyOn(process, "kill").mockImplementation(() => true);

    const dispatched = dispatchEmergencySignal("SIGTERM");

    expect(dispatched).toBe("kill");
    expect(listenerCountSpy).toHaveBeenCalledWith("SIGTERM");
    expect(killSpy).toHaveBeenCalledWith(process.pid, "SIGTERM");
  });
});
