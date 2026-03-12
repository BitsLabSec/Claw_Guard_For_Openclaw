import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

type RecordValue = Record<string, unknown>;

export type EnabledSnapshot = {
  hadEnabled: boolean;
  enabledValue?: unknown;
};

export type PauseSnapshot = {
  version: 1;
  savedAt: string;
  cron: {
    existed: boolean;
    state: EnabledSnapshot;
  };
  channels: Record<string, EnabledSnapshot>;
};

export type PauseApplyResult = {
  nextConfig: RecordValue;
  snapshot: PauseSnapshot;
  pausedChannels: string[];
};

export type ResumeApplyResult = {
  nextConfig: RecordValue;
  restoredChannels: string[];
};

const RESERVED_CHANNEL_KEYS = new Set(["defaults", "modelByChannel"]);

function isRecord(value: unknown): value is RecordValue {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function ensureRecord(parent: RecordValue, key: string): RecordValue {
  const current = parent[key];
  if (isRecord(current)) {
    return current;
  }
  const created: RecordValue = {};
  parent[key] = created;
  return created;
}

function captureEnabledState(value: RecordValue): EnabledSnapshot {
  const hadEnabled = Object.hasOwn(value, "enabled");
  if (!hadEnabled) {
    return { hadEnabled: false };
  }
  return { hadEnabled: true, enabledValue: value.enabled };
}

function restoreEnabledState(target: RecordValue, snapshot: EnabledSnapshot): void {
  if (!snapshot.hadEnabled) {
    delete target.enabled;
    return;
  }
  target.enabled = snapshot.enabledValue;
}

function resolveWorkingConfig(config: unknown): RecordValue {
  if (!isRecord(config)) {
    throw new Error("openclaw config is not an object");
  }
  return structuredClone(config) as RecordValue;
}

function setPauseActive(rootConfig: RecordValue, active: boolean): void {
  const plugins = ensureRecord(rootConfig, "plugins");
  const entries = ensureRecord(plugins, "entries");
  const guardEntry = ensureRecord(entries, "claw-guard");
  const guardConfig = ensureRecord(guardEntry, "config");
  const pauseConfig = ensureRecord(guardConfig, "pause");
  pauseConfig.active = active;
}

export function applyEmergencyPause(config: unknown): PauseApplyResult {
  const nextConfig = resolveWorkingConfig(config);
  const snapshot: PauseSnapshot = {
    version: 1,
    savedAt: new Date().toISOString(),
    cron: {
      existed: false,
      state: { hadEnabled: false },
    },
    channels: {},
  };
  const pausedChannels: string[] = [];

  const channelsRaw = nextConfig.channels;
  if (isRecord(channelsRaw)) {
    for (const [channelKey, channelValue] of Object.entries(channelsRaw)) {
      if (RESERVED_CHANNEL_KEYS.has(channelKey) || !isRecord(channelValue)) {
        continue;
      }
      snapshot.channels[channelKey] = captureEnabledState(channelValue);
      channelValue.enabled = false;
      pausedChannels.push(channelKey);
    }
  }

  if (isRecord(nextConfig.cron)) {
    snapshot.cron = {
      existed: true,
      state: captureEnabledState(nextConfig.cron),
    };
    nextConfig.cron.enabled = false;
  } else {
    nextConfig.cron = { enabled: false };
    snapshot.cron = {
      existed: false,
      state: { hadEnabled: false },
    };
  }

  setPauseActive(nextConfig, true);
  return { nextConfig, snapshot, pausedChannels };
}

export function applyEmergencyResume(config: unknown, snapshot: PauseSnapshot): ResumeApplyResult {
  const nextConfig = resolveWorkingConfig(config);
  const restoredChannels: string[] = [];

  const channelsRaw = nextConfig.channels;
  if (isRecord(channelsRaw)) {
    for (const [channelKey, channelSnapshot] of Object.entries(snapshot.channels)) {
      const target = channelsRaw[channelKey];
      if (!isRecord(target)) {
        continue;
      }
      restoreEnabledState(target, channelSnapshot);
      restoredChannels.push(channelKey);
    }
  }

  if (snapshot.cron.existed) {
    const cron = ensureRecord(nextConfig, "cron");
    restoreEnabledState(cron, snapshot.cron.state);
  } else if (isRecord(nextConfig.cron)) {
    delete nextConfig.cron.enabled;
  }

  setPauseActive(nextConfig, false);
  return { nextConfig, restoredChannels };
}

export function resolveEmergencySignal(config: unknown): "SIGUSR1" | "SIGTERM" {
  if (!isRecord(config)) {
    return "SIGUSR1";
  }
  const commands = config.commands;
  if (!isRecord(commands)) {
    return "SIGUSR1";
  }
  if (commands.restart === false) {
    return "SIGTERM";
  }
  return "SIGUSR1";
}

export function dispatchEmergencySignal(signal: "SIGUSR1" | "SIGTERM"): "emit" | "kill" {
  if (process.listenerCount(signal) > 0) {
    process.emit(signal);
    return "emit";
  }
  process.kill(process.pid, signal);
  return "kill";
}

function parsePauseSnapshot(raw: unknown): PauseSnapshot | null {
  if (!isRecord(raw)) {
    return null;
  }
  if (raw.version !== 1 || !isRecord(raw.channels) || !isRecord(raw.cron)) {
    return null;
  }
  if (typeof raw.savedAt !== "string" || !raw.savedAt.trim()) {
    return null;
  }
  const cron = raw.cron;
  if (typeof cron.existed !== "boolean" || !isRecord(cron.state)) {
    return null;
  }
  const cronState = cron.state;
  if (typeof cronState.hadEnabled !== "boolean") {
    return null;
  }
  const channels: Record<string, EnabledSnapshot> = {};
  for (const [channelKey, value] of Object.entries(raw.channels)) {
    if (!isRecord(value) || typeof value.hadEnabled !== "boolean") {
      return null;
    }
    channels[channelKey] = {
      hadEnabled: value.hadEnabled,
      enabledValue: value.enabledValue,
    };
  }
  return {
    version: 1,
    savedAt: raw.savedAt,
    cron: {
      existed: cron.existed,
      state: {
        hadEnabled: cronState.hadEnabled,
        enabledValue: cronState.enabledValue,
      },
    },
    channels,
  };
}

export async function readPauseSnapshot(filePath: string): Promise<PauseSnapshot | null> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = JSON.parse(content) as unknown;
    return parsePauseSnapshot(parsed);
  } catch {
    return null;
  }
}

export async function writePauseSnapshot(filePath: string, snapshot: PauseSnapshot): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
}

export async function clearPauseSnapshot(filePath: string): Promise<void> {
  await rm(filePath, { force: true });
}
