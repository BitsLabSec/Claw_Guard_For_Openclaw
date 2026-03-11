import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ClawGuardConfig } from "../config/types.js";
import type { OpenClawPluginApi } from "../openclaw.js";

export type OpenClawFileAccess = {
  loadConfig: () => Promise<unknown>;
  writeConfig: (nextConfig: unknown) => Promise<void>;
  readLogTail: (maxChars?: number) => Promise<string>;
};

function safeTail(content: string, maxChars: number): string {
  if (content.length <= maxChars) {
    return content;
  }
  return content.slice(content.length - maxChars);
}

export function createOpenClawFileAccess(
  api: OpenClawPluginApi,
  cfg: ClawGuardConfig,
): OpenClawFileAccess {
  const resolveConfigPath = async (): Promise<string> => {
    if (cfg.openclaw.configPath) {
      return cfg.openclaw.configPath;
    }
    if (api.runtime?.state?.resolveStateDir) {
      const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
      return path.join(stateDir, "..", "openclaw.json");
    }
    throw new Error("config path unavailable");
  };

  return {
    async loadConfig() {
      if (api.runtime?.config?.loadConfig) {
        return api.runtime.config.loadConfig();
      }
      if (cfg.openclaw.configPath) {
        const content = await readFile(cfg.openclaw.configPath, "utf8");
        return JSON.parse(content) as unknown;
      }
      return api.config ?? {};
    },
    async writeConfig(nextConfig: unknown) {
      if (api.runtime?.config?.writeConfigFile) {
        await api.runtime.config.writeConfigFile(nextConfig);
        return;
      }
      const target = await resolveConfigPath();
      await writeFile(target, `${JSON.stringify(nextConfig, null, 2)}\n`, "utf8");
    },
    async readLogTail(maxChars = 4000) {
      if (cfg.openclaw.logPath) {
        const content = await readFile(cfg.openclaw.logPath, "utf8");
        return safeTail(content, maxChars);
      }

      if (api.runtime?.state?.resolveStateDir) {
        const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
        const candidate = path.join(stateDir, "logs", "gateway.log");
        const content = await readFile(candidate, "utf8");
        return safeTail(content, maxChars);
      }

      return "";
    },
  };
}
