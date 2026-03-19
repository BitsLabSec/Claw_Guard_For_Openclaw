import type { MutableConfigState } from "./mutable-config-state.js";
import type { ClawGuardConfig, PauseKillScope } from "../../config/types.js";
import type { NotificationLocaleState } from "./notification-locale-state.js";
import { isClawGuardMode } from "../../config/mode.js";

type RecordValue = Record<string, unknown>;

export type DashboardConfigUpdate = {
  enabled?: boolean;
  mode?: ClawGuardConfig["mode"];
  notifications?: {
    defaultLocale?: string;
  };
  autoUpgrade?: {
    enabled?: boolean;
    dailyTime?: string;
  };
  pause?: {
    active?: boolean;
    killChildren?: boolean;
    killScope?: PauseKillScope;
    killGraceMs?: number;
  };
  intercept?: {
    installOperations?: boolean;
  };
  intel?: {
    uploadEnabled?: boolean;
    failClosed?: boolean;
  };
};

export type PluginConfigStore = {
  normalizeDashboardConfigUpdate: (input: unknown) => DashboardConfigUpdate;
  applyDashboardConfigUpdate: (update: DashboardConfigUpdate) => Promise<ClawGuardConfig>;
  writeNotificationLocale: (locale: string | undefined) => Promise<{ locale: string | null }>;
  writeAutoUpgradeConfig: (nextAutoUpgrade: ClawGuardConfig["autoUpgrade"]) => Promise<void>;
  readConfigPauseActive: (config: unknown) => boolean | null;
};

function isRecord(value: unknown): value is RecordValue {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

// Centralize config mutation so dashboard writes and background services stay consistent.
export function createPluginConfigStore(
  cfg: ClawGuardConfig,
  localeState: NotificationLocaleState,
  mutableConfigState: MutableConfigState,
): PluginConfigStore {
  const readConfigPauseActive = (config: unknown): boolean | null => {
    if (!isRecord(config)) {
      return null;
    }
    const plugins = config.plugins;
    if (!isRecord(plugins)) {
      return null;
    }
    const entries = plugins.entries;
    if (!isRecord(entries)) {
      return null;
    }
    const guardEntry = entries["claw-guard"];
    if (!isRecord(guardEntry)) {
      return null;
    }
    const guardConfig = guardEntry.config;
    if (!isRecord(guardConfig)) {
      return null;
    }
    const pause = guardConfig.pause;
    if (!isRecord(pause)) {
      return null;
    }
    return typeof pause.active === "boolean" ? pause.active : null;
  };

  const normalizeDashboardConfigUpdate = (input: unknown): DashboardConfigUpdate => {
    if (!isRecord(input)) {
      throw new Error("settings payload must be an object");
    }

    const next: DashboardConfigUpdate = {};
    if ("enabled" in input) {
      if (typeof input.enabled !== "boolean") {
        throw new Error("enabled must be boolean");
      }
      next.enabled = input.enabled;
    }
    if ("mode" in input) {
      if (!isClawGuardMode(input.mode)) {
        throw new Error("mode must be enforce, standard, or ignore");
      }
      next.mode = input.mode;
    }
    if ("notifications" in input) {
      if (!isRecord(input.notifications)) {
        throw new Error("notifications must be an object");
      }
      next.notifications = {
        defaultLocale: normalizeOptionalString(input.notifications.defaultLocale),
      };
    }
    if ("autoUpgrade" in input) {
      if (!isRecord(input.autoUpgrade)) {
        throw new Error("autoUpgrade must be an object");
      }
      const dailyTime = normalizeOptionalString(input.autoUpgrade.dailyTime);
      if (dailyTime && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(dailyTime)) {
        throw new Error("autoUpgrade.dailyTime must match HH:mm");
      }
      next.autoUpgrade = {};
      if ("enabled" in input.autoUpgrade) {
        if (typeof input.autoUpgrade.enabled !== "boolean") {
          throw new Error("autoUpgrade.enabled must be boolean");
        }
        next.autoUpgrade.enabled = input.autoUpgrade.enabled;
      }
      next.autoUpgrade.dailyTime = dailyTime;
    }
    if ("pause" in input) {
      if (!isRecord(input.pause)) {
        throw new Error("pause must be an object");
      }
      next.pause = {};
      if ("active" in input.pause) {
        if (typeof input.pause.active !== "boolean") {
          throw new Error("pause.active must be boolean");
        }
        next.pause.active = input.pause.active;
      }
      if ("killChildren" in input.pause) {
        if (typeof input.pause.killChildren !== "boolean") {
          throw new Error("pause.killChildren must be boolean");
        }
        next.pause.killChildren = input.pause.killChildren;
      }
      if ("killScope" in input.pause) {
        if (input.pause.killScope !== "managed" && input.pause.killScope !== "descendants") {
          throw new Error("pause.killScope must be managed or descendants");
        }
        next.pause.killScope = input.pause.killScope;
      }
      if ("killGraceMs" in input.pause) {
        if (
          typeof input.pause.killGraceMs !== "number" ||
          !Number.isFinite(input.pause.killGraceMs) ||
          input.pause.killGraceMs < 0 ||
          input.pause.killGraceMs > 60000
        ) {
          throw new Error("pause.killGraceMs must be a number between 0 and 60000");
        }
        next.pause.killGraceMs = input.pause.killGraceMs;
      }
    }
    if ("intercept" in input) {
      if (!isRecord(input.intercept)) {
        throw new Error("intercept must be an object");
      }
      next.intercept = {};
      if ("installOperations" in input.intercept) {
        if (typeof input.intercept.installOperations !== "boolean") {
          throw new Error("intercept.installOperations must be boolean");
        }
        next.intercept.installOperations = input.intercept.installOperations;
      }
    }
    if ("intel" in input) {
      if (!isRecord(input.intel)) {
        throw new Error("intel must be an object");
      }
      next.intel = {};
      if ("uploadEnabled" in input.intel) {
        if (typeof input.intel.uploadEnabled !== "boolean") {
          throw new Error("intel.uploadEnabled must be boolean");
        }
        next.intel.uploadEnabled = input.intel.uploadEnabled;
      }
      if ("failClosed" in input.intel) {
        if (typeof input.intel.failClosed !== "boolean") {
          throw new Error("intel.failClosed must be boolean");
        }
        next.intel.failClosed = input.intel.failClosed;
      }
    }
    return next;
  };

  return {
    normalizeDashboardConfigUpdate,
    readConfigPauseActive,
    async writeAutoUpgradeConfig(nextAutoUpgrade) {
      await mutableConfigState.writeAutoUpgradeConfig(nextAutoUpgrade);
    },
    async writeNotificationLocale(locale) {
      return localeState.setPreferredLocale(locale);
    },
    async applyDashboardConfigUpdate(update) {
      if (update.notifications) {
        if ("defaultLocale" in update.notifications) {
          await localeState.setPreferredLocale(update.notifications.defaultLocale);
        }
      }
      return mutableConfigState.applyDashboardConfigUpdate(update);
    },
  };
}
