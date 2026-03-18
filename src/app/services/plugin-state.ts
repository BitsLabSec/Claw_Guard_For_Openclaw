import os from "node:os";
import path from "node:path";
import type { ClawGuardConfig } from "../../config/types.js";
import type { OpenClawPluginApi } from "../../openclaw.js";

const FALLBACK_STATE_DIR = path.join(os.homedir(), ".openclaw", "state", "claw-guard");
const PAUSE_SNAPSHOT_FILENAME = "pause-snapshot.json";
const AUTO_UPGRADE_STATE_FILENAME = "auto-upgrade.json";
const NOTIFICATION_LOCALE_STATE_FILENAME = "notification-locale.json";
const MUTABLE_CONFIG_STATE_FILENAME = "mutable-config.json";
const SKILL_REPORTS_DIRNAME = "skill-reports";

export type PluginStatePaths = {
  resolvePluginStateDir: () => string | null;
  defaultLogPath: () => string;
  resolvePauseSnapshotPath: () => Promise<string>;
  resolveAutoUpgradeStatePath: () => Promise<string>;
  resolveNotificationLocaleStatePath: () => Promise<string>;
  resolveMutableConfigStatePath: () => string;
  resolveSkillReportPath: (sessionKey?: string) => Promise<string>;
  resolveOpenClawConfigPath: () => Promise<string | undefined>;
};

function sanitizeStateFilenameSegment(value: string | undefined): string {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) {
    return "default";
  }
  return normalized.replace(/[^a-zA-Z0-9._-]+/g, "_");
}

// Keep path resolution in one place so runtime services share the same filesystem contract.
export function createPluginStatePaths(
  api: OpenClawPluginApi,
  cfg: ClawGuardConfig,
): PluginStatePaths {
  const resolvePluginStateDir = (): string | null => {
    if (typeof api.resolvePath !== "function") {
      return null;
    }
    const resolved = api.resolvePath("state:claw-guard");
    if (!resolved || resolved.includes("state:")) {
      return null;
    }
    return resolved;
  };

  return {
    resolvePluginStateDir,
    resolveMutableConfigStatePath() {
      return path.join(resolvePluginStateDir() ?? FALLBACK_STATE_DIR, MUTABLE_CONFIG_STATE_FILENAME);
    },
    defaultLogPath() {
      return path.join(resolvePluginStateDir() ?? FALLBACK_STATE_DIR, "audit.jsonl");
    },
    async resolvePauseSnapshotPath() {
      const pluginStateDir = resolvePluginStateDir();
      if (pluginStateDir) {
        return path.join(pluginStateDir, PAUSE_SNAPSHOT_FILENAME);
      }
      if (api.runtime?.state?.resolveStateDir) {
        const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
        return path.join(stateDir, "claw-guard", PAUSE_SNAPSHOT_FILENAME);
      }
      return path.join(FALLBACK_STATE_DIR, PAUSE_SNAPSHOT_FILENAME);
    },
    async resolveAutoUpgradeStatePath() {
      const pluginStateDir = resolvePluginStateDir();
      if (pluginStateDir) {
        return path.join(pluginStateDir, AUTO_UPGRADE_STATE_FILENAME);
      }
      if (api.runtime?.state?.resolveStateDir) {
        const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
        return path.join(stateDir, "claw-guard", AUTO_UPGRADE_STATE_FILENAME);
      }
      return path.join(FALLBACK_STATE_DIR, AUTO_UPGRADE_STATE_FILENAME);
    },
    async resolveNotificationLocaleStatePath() {
      const pluginStateDir = resolvePluginStateDir();
      if (pluginStateDir) {
        return path.join(pluginStateDir, NOTIFICATION_LOCALE_STATE_FILENAME);
      }
      if (api.runtime?.state?.resolveStateDir) {
        const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
        return path.join(stateDir, "claw-guard", NOTIFICATION_LOCALE_STATE_FILENAME);
      }
      return path.join(FALLBACK_STATE_DIR, NOTIFICATION_LOCALE_STATE_FILENAME);
    },
    async resolveSkillReportPath(sessionKey) {
      const filename = `${sanitizeStateFilenameSegment(sessionKey)}.json`;
      const pluginStateDir = resolvePluginStateDir();
      if (pluginStateDir) {
        return path.join(pluginStateDir, SKILL_REPORTS_DIRNAME, filename);
      }
      if (api.runtime?.state?.resolveStateDir) {
        const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
        return path.join(stateDir, "claw-guard", SKILL_REPORTS_DIRNAME, filename);
      }
      return path.join(FALLBACK_STATE_DIR, SKILL_REPORTS_DIRNAME, filename);
    },
    async resolveOpenClawConfigPath() {
      if (cfg.openclaw.configPath) {
        return cfg.openclaw.configPath;
      }
      if (api.runtime?.state?.resolveStateDir) {
        const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
        return path.join(stateDir, "..", "openclaw.json");
      }
      return undefined;
    },
  };
}
