import { mkdir, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ClawGuardConfig, ClawGuardMode, PauseKillScope } from "../../config/types.js";
import { normalizeStoredClawGuardMode } from "../../config/mode.js";
import type { DashboardConfigUpdate } from "./plugin-config-store.js";

type MutableConfigStateFile = {
  enabled?: boolean;
  mode?: ClawGuardMode;
  autoUpgrade?: {
    enabled?: boolean;
    dailyTime?: string | null;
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
  updatedAt?: string;
};

export type MutableConfigState = {
  writeAutoUpgradeConfig: (nextAutoUpgrade: ClawGuardConfig["autoUpgrade"]) => Promise<void>;
  applyDashboardConfigUpdate: (update: DashboardConfigUpdate) => Promise<ClawGuardConfig>;
};

type CreateMutableConfigStateDeps = {
  cfg: ClawGuardConfig;
  resolveStatePath: () => string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function sanitizeState(input: unknown): MutableConfigStateFile {
  if (!isRecord(input)) {
    return {};
  }

  const next: MutableConfigStateFile = {};
  if (typeof input.enabled === "boolean") {
    next.enabled = input.enabled;
  }
  const normalizedMode = normalizeStoredClawGuardMode(input.mode);
  if (normalizedMode) {
    next.mode = normalizedMode;
  }
  if (isRecord(input.autoUpgrade)) {
    next.autoUpgrade = {};
    if (typeof input.autoUpgrade.enabled === "boolean") {
      next.autoUpgrade.enabled = input.autoUpgrade.enabled;
    }
    if (typeof input.autoUpgrade.dailyTime === "string" && input.autoUpgrade.dailyTime.trim()) {
      next.autoUpgrade.dailyTime = input.autoUpgrade.dailyTime.trim();
    } else if (input.autoUpgrade.dailyTime === null) {
      next.autoUpgrade.dailyTime = null;
    }
  }
  if (isRecord(input.pause)) {
    next.pause = {};
    if (typeof input.pause.active === "boolean") {
      next.pause.active = input.pause.active;
    }
    if (typeof input.pause.killChildren === "boolean") {
      next.pause.killChildren = input.pause.killChildren;
    }
    if (input.pause.killScope === "managed" || input.pause.killScope === "descendants") {
      next.pause.killScope = input.pause.killScope;
    }
    if (typeof input.pause.killGraceMs === "number" && Number.isFinite(input.pause.killGraceMs)) {
      next.pause.killGraceMs = Math.max(0, Math.min(60000, Math.floor(input.pause.killGraceMs)));
    }
  }
  if (isRecord(input.intercept)) {
    next.intercept = {};
    if (typeof input.intercept.installOperations === "boolean") {
      next.intercept.installOperations = input.intercept.installOperations;
    }
  }
  if (isRecord(input.intel)) {
    next.intel = {};
    if (typeof input.intel.uploadEnabled === "boolean") {
      next.intel.uploadEnabled = input.intel.uploadEnabled;
    }
    if (typeof input.intel.failClosed === "boolean") {
      next.intel.failClosed = input.intel.failClosed;
    }
  }
  return next;
}

function applyStateToConfig(cfg: ClawGuardConfig, state: MutableConfigStateFile): void {
  if (typeof state.enabled === "boolean") {
    cfg.enabled = state.enabled;
  }
  if (state.mode) {
    cfg.mode = state.mode;
  }
  if (state.autoUpgrade) {
    if (typeof state.autoUpgrade.enabled === "boolean") {
      cfg.autoUpgrade.enabled = state.autoUpgrade.enabled;
    }
    if ("dailyTime" in state.autoUpgrade) {
      cfg.autoUpgrade.dailyTime = state.autoUpgrade.dailyTime ?? undefined;
    }
  }
  if (state.pause) {
    if (typeof state.pause.active === "boolean") {
      cfg.pause.active = state.pause.active;
    }
    if (typeof state.pause.killChildren === "boolean") {
      cfg.pause.killChildren = state.pause.killChildren;
    }
    if (state.pause.killScope) {
      cfg.pause.killScope = state.pause.killScope;
    }
    if (typeof state.pause.killGraceMs === "number") {
      cfg.pause.killGraceMs = state.pause.killGraceMs;
    }
  }
  if (state.intercept && typeof state.intercept.installOperations === "boolean") {
    cfg.intercept.installOperations = state.intercept.installOperations;
  }
  if (state.intel) {
    if (typeof state.intel.uploadEnabled === "boolean") {
      cfg.intel.uploadEnabled = state.intel.uploadEnabled;
    }
    if (typeof state.intel.failClosed === "boolean") {
      cfg.intel.failClosed = state.intel.failClosed;
    }
  }
}

// Keep mutable plugin-owned settings outside openclaw.json so dashboard and command writes stay restart-free.
export function createMutableConfigState(deps: CreateMutableConfigStateDeps): MutableConfigState {
  const statePath = deps.resolveStatePath();
  let persisted: MutableConfigStateFile = {};
  if (existsSync(statePath)) {
    try {
      persisted = sanitizeState(JSON.parse(readFileSync(statePath, "utf8")) as unknown);
    } catch {
      persisted = {};
    }
  }
  applyStateToConfig(deps.cfg, persisted);

  const writeState = async (): Promise<void> => {
    await mkdir(path.dirname(statePath), { recursive: true });
    await writeFile(
      statePath,
      `${JSON.stringify(
        {
          ...persisted,
          updatedAt: new Date().toISOString(),
        } satisfies MutableConfigStateFile,
        null,
        2,
      )}\n`,
      "utf8",
    );
  };

  return {
    async writeAutoUpgradeConfig(nextAutoUpgrade) {
      persisted.autoUpgrade = {
        enabled: nextAutoUpgrade.enabled,
        dailyTime: nextAutoUpgrade.dailyTime ?? null,
      };
      applyStateToConfig(deps.cfg, { autoUpgrade: persisted.autoUpgrade });
      await writeState();
    },
    async applyDashboardConfigUpdate(update) {
      if (typeof update.enabled === "boolean") {
        persisted.enabled = update.enabled;
      }
      if (update.mode) {
        persisted.mode = update.mode;
      }
      if (update.autoUpgrade) {
        persisted.autoUpgrade = persisted.autoUpgrade ?? {};
        if (typeof update.autoUpgrade.enabled === "boolean") {
          persisted.autoUpgrade.enabled = update.autoUpgrade.enabled;
        }
        if ("dailyTime" in update.autoUpgrade) {
          persisted.autoUpgrade.dailyTime = update.autoUpgrade.dailyTime ?? null;
        }
      }
      if (update.pause) {
        persisted.pause = persisted.pause ?? {};
        if (typeof update.pause.active === "boolean") {
          persisted.pause.active = update.pause.active;
        }
        if (typeof update.pause.killChildren === "boolean") {
          persisted.pause.killChildren = update.pause.killChildren;
        }
        if (update.pause.killScope) {
          persisted.pause.killScope = update.pause.killScope;
        }
        if (typeof update.pause.killGraceMs === "number") {
          persisted.pause.killGraceMs = update.pause.killGraceMs;
        }
      }
      if (update.intercept) {
        persisted.intercept = persisted.intercept ?? {};
        if (typeof update.intercept.installOperations === "boolean") {
          persisted.intercept.installOperations = update.intercept.installOperations;
        }
      }
      if (update.intel) {
        persisted.intel = persisted.intel ?? {};
        if (typeof update.intel.uploadEnabled === "boolean") {
          persisted.intel.uploadEnabled = update.intel.uploadEnabled;
        }
        if (typeof update.intel.failClosed === "boolean") {
          persisted.intel.failClosed = update.intel.failClosed;
        }
      }

      applyStateToConfig(deps.cfg, persisted);
      await writeState();
      return deps.cfg;
    },
  };
}
