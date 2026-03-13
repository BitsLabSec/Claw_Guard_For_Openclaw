import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ClawGuardConfig } from "../config/types.js";
import type { OpenClawPluginLogger, OpenClawPluginService } from "../openclaw.js";
import { checkForOpenClawUpdate } from "./auto-upgrade-check.js";
import type { OpenClawUpgradeLaunchResult } from "./upgrade.js";

export type AutoUpgradeState = {
  lastCheckAt?: string;
  lastResult?: string;
  lastError?: string;
  lastAvailableVersion?: string;
  lastChannel?: string;
  lastTarget?: string;
  lastLaunchMessage?: string;
};

type AutoUpgradeRuntimeState = {
  started: boolean;
  running: boolean;
  nextRunAt: string | null;
  timer: NodeJS.Timeout | null;
};

type AutoUpgradeStatus = {
  enabled: boolean;
  dailyTime: string | null;
  timezone: string | null;
  serviceStarted: boolean;
  running: boolean;
  nextRunAt: string | null;
  lastCheckAt: string | null;
  lastResult: string | null;
  lastError: string | null;
  lastAvailableVersion: string | null;
  lastChannel: string | null;
  lastTarget: string | null;
  lastLaunchMessage: string | null;
};

type AutoUpgradeControllerDeps = {
  logger: OpenClawPluginLogger;
  getConfig: () => ClawGuardConfig["autoUpgrade"];
  setConfig: (nextConfig: ClawGuardConfig["autoUpgrade"]) => Promise<void>;
  resolveStatePath: () => Promise<string>;
  isPaused: () => boolean;
  launchUpgrade: (target: string) => Promise<OpenClawUpgradeLaunchResult>;
};

const DAILY_TIME_RE = /^(\d{1,2}):(\d{2})$/;
const MIN_TIMER_DELAY_MS = 1_000;

function localTimezone(): string | null {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return tz || null;
}

function normalizeDailyTime(raw: string): string | null {
  const trimmed = raw.trim();
  const match = DAILY_TIME_RE.exec(trimmed);
  if (!match) {
    return null;
  }
  const hour = Number.parseInt(match[1] ?? "", 10);
  const minute = Number.parseInt(match[2] ?? "", 10);
  if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function parseDailyTime(raw: string): { hour: number; minute: number } | null {
  const normalized = normalizeDailyTime(raw);
  if (!normalized) {
    return null;
  }
  const [hourText = "", minuteText = ""] = normalized.split(":");
  return {
    hour: Number.parseInt(hourText, 10),
    minute: Number.parseInt(minuteText, 10),
  };
}

function computeNextRunAt(dailyTime: string | undefined, now: Date = new Date()): Date | null {
  const parsed = dailyTime ? parseDailyTime(dailyTime) : null;
  if (!parsed) {
    return null;
  }
  const next = new Date(now);
  next.setSeconds(0, 0);
  next.setHours(parsed.hour, parsed.minute, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sanitizeState(input: AutoUpgradeState): AutoUpgradeState {
  const next: AutoUpgradeState = {};
  if (typeof input.lastCheckAt === "string" && input.lastCheckAt.trim()) {
    next.lastCheckAt = input.lastCheckAt;
  }
  if (typeof input.lastResult === "string" && input.lastResult.trim()) {
    next.lastResult = input.lastResult;
  }
  if (typeof input.lastError === "string" && input.lastError.trim()) {
    next.lastError = input.lastError;
  }
  if (typeof input.lastAvailableVersion === "string" && input.lastAvailableVersion.trim()) {
    next.lastAvailableVersion = input.lastAvailableVersion;
  }
  if (typeof input.lastChannel === "string" && input.lastChannel.trim()) {
    next.lastChannel = input.lastChannel;
  }
  if (typeof input.lastTarget === "string" && input.lastTarget.trim()) {
    next.lastTarget = input.lastTarget;
  }
  if (typeof input.lastLaunchMessage === "string" && input.lastLaunchMessage.trim()) {
    next.lastLaunchMessage = input.lastLaunchMessage;
  }
  return next;
}

async function readAutoUpgradeState(filePath: string): Promise<AutoUpgradeState> {
  try {
    const content = await readFile(filePath, "utf8");
    const parsed = JSON.parse(content) as unknown;
    if (!isRecord(parsed)) {
      return {};
    }
    return sanitizeState(parsed as AutoUpgradeState);
  } catch {
    return {};
  }
}

async function writeAutoUpgradeState(filePath: string, state: AutoUpgradeState): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, `${JSON.stringify(sanitizeState(state), null, 2)}\n`, "utf8");
}

function usageText(): string {
  return [
    "用法：",
    "/sec_auto_upgrade status",
    "/sec_auto_upgrade on <HH:mm>",
    "/sec_auto_upgrade off",
  ].join("\n");
}

export function createAutoUpgradeController(deps: AutoUpgradeControllerDeps): {
  service: OpenClawPluginService;
  runCommand: (rawArgs: string) => Promise<string>;
  runNow: () => Promise<void>;
} {
  const runtime: AutoUpgradeRuntimeState = {
    started: false,
    running: false,
    nextRunAt: null,
    timer: null,
  };

  const clearTimer = () => {
    if (runtime.timer) {
      clearTimeout(runtime.timer);
      runtime.timer = null;
    }
    runtime.nextRunAt = null;
  };

  const statusSnapshot = async (): Promise<AutoUpgradeStatus> => {
    const cfg = deps.getConfig();
    const state = await readAutoUpgradeState(await deps.resolveStatePath());
    const nextRunAt =
      runtime.nextRunAt ??
      computeNextRunAt(cfg.enabled ? cfg.dailyTime : undefined)?.toISOString() ??
      null;

    return {
      enabled: cfg.enabled,
      dailyTime: cfg.dailyTime ?? null,
      timezone: localTimezone(),
      serviceStarted: runtime.started,
      running: runtime.running,
      nextRunAt,
      lastCheckAt: state.lastCheckAt ?? null,
      lastResult: state.lastResult ?? null,
      lastError: state.lastError ?? null,
      lastAvailableVersion: state.lastAvailableVersion ?? null,
      lastChannel: state.lastChannel ?? null,
      lastTarget: state.lastTarget ?? null,
      lastLaunchMessage: state.lastLaunchMessage ?? null,
    };
  };

  const scheduleNext = async (): Promise<void> => {
    clearTimer();
    const cfg = deps.getConfig();
    if (!cfg.enabled || !cfg.dailyTime) {
      return;
    }

    const nextRun = computeNextRunAt(cfg.dailyTime);
    runtime.nextRunAt = nextRun?.toISOString() ?? null;
    if (!runtime.started || !nextRun) {
      return;
    }

    const delayMs = Math.max(nextRun.getTime() - Date.now(), MIN_TIMER_DELAY_MS);
    runtime.timer = setTimeout(() => {
      void runScheduledCheck();
    }, delayMs);
    runtime.timer.unref?.();
  };

  const runScheduledCheck = async (): Promise<void> => {
    clearTimer();

    const cfg = deps.getConfig();
    if (!cfg.enabled || !cfg.dailyTime) {
      return;
    }
    if (runtime.running) {
      await scheduleNext();
      return;
    }

    runtime.running = true;
    const statePath = await deps.resolveStatePath();
    const previous = await readAutoUpgradeState(statePath);
    const checkedAt = new Date().toISOString();

    try {
      if (deps.isPaused()) {
        await writeAutoUpgradeState(statePath, {
          ...previous,
          lastCheckAt: checkedAt,
          lastResult: "skipped_paused",
          lastError: undefined,
        });
        return;
      }

      const updateStatus = await checkForOpenClawUpdate();
      if (!updateStatus.ok) {
        await writeAutoUpgradeState(statePath, {
          ...previous,
          lastCheckAt: checkedAt,
          lastResult: "check_failed",
          lastError: updateStatus.error ?? "update check failed",
          lastAvailableVersion: undefined,
        });
        deps.logger.warn(`claw-guard auto upgrade check failed: ${updateStatus.error ?? "unknown error"}`);
        return;
      }

      if (!updateStatus.available) {
        await writeAutoUpgradeState(statePath, {
          ...previous,
          lastCheckAt: checkedAt,
          lastResult: "up_to_date",
          lastError: undefined,
          lastAvailableVersion: undefined,
          lastChannel: updateStatus.channel ?? undefined,
          lastTarget: undefined,
          lastLaunchMessage: undefined,
        });
        deps.logger.info("claw-guard auto upgrade check: already up to date");
        return;
      }

      const target = updateStatus.channel === "beta" || updateStatus.channel === "dev" ? updateStatus.channel : "latest";
      const launchResult = await deps.launchUpgrade(target);
      await writeAutoUpgradeState(statePath, {
        ...previous,
        lastCheckAt: checkedAt,
        lastResult: launchResult.ok ? "update_started" : "launch_failed",
        lastError: launchResult.ok ? undefined : launchResult.message,
        lastAvailableVersion: updateStatus.latestVersion ?? undefined,
        lastChannel: updateStatus.channel ?? undefined,
        lastTarget: target,
        lastLaunchMessage: launchResult.message,
      });

      if (launchResult.ok) {
        deps.logger.warn(
          `claw-guard auto upgrade launched target=${target} latest=${updateStatus.latestVersion ?? "unknown"}`,
        );
      } else {
        deps.logger.error(`claw-guard auto upgrade launch failed: ${launchResult.message}`);
      }
    } finally {
      runtime.running = false;
      await scheduleNext();
    }
  };

  const runCommand = async (rawArgs: string): Promise<string> => {
    const args = rawArgs.trim();
    if (!args || /^status$/i.test(args)) {
      return JSON.stringify(await statusSnapshot(), null, 2);
    }

    if (/^off$/i.test(args)) {
      await deps.setConfig({
        enabled: false,
        dailyTime: deps.getConfig().dailyTime,
      });
      clearTimer();
      return JSON.stringify(
        {
          ok: true,
          enabled: false,
          message: "auto upgrade disabled",
        },
        null,
        2,
      );
    }

    const enableMatch = /^(?:on|enable)\s+(\S+)$/i.exec(args);
    if (!enableMatch) {
      return usageText();
    }

    const dailyTime = normalizeDailyTime(enableMatch[1] ?? "");
    if (!dailyTime) {
      return `时间格式无效，请使用 HH:mm（24 小时制），例如 /sec_auto_upgrade on 03:30\n\n${usageText()}`;
    }

    await deps.setConfig({
      enabled: true,
      dailyTime,
    });
    await scheduleNext();
    return JSON.stringify(
      {
        ok: true,
        enabled: true,
        dailyTime,
        nextRunAt: runtime.nextRunAt,
        message: "auto upgrade scheduled",
      },
      null,
      2,
    );
  };

  const service: OpenClawPluginService = {
    id: "claw-guard-auto-upgrade",
    start: async () => {
      runtime.started = true;
      await scheduleNext();
    },
    stop: async () => {
      runtime.started = false;
      clearTimer();
    },
  };

  return {
    service,
    runCommand,
    runNow: runScheduledCheck,
  };
}
