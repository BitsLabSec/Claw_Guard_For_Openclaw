import type {
  ClawGuardConfig,
  ClawGuardMode,
  ClawGuardRuleList,
  PauseKillScope,
} from "./types.js";

const DEFAULT_INTEL_ENDPOINT = "https://api.clawguard.cc";

function readEnvOverride(name: string): string | undefined {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean);
}

function resolveRuleList(value: unknown): ClawGuardRuleList {
  if (!isRecord(value)) {
    return { commands: [], paths: [], urls: [] };
  }
  return {
    commands: stringArray(value.commands),
    paths: stringArray(value.paths),
    urls: stringArray(value.urls),
  };
}

function resolveMode(value: unknown): ClawGuardMode {
  if (value === "audit" || value === "enforce") {
    return value;
  }
  return "enforce";
}

function resolvePauseKillScope(value: unknown): PauseKillScope {
  if (value === "managed" || value === "descendants") {
    return value;
  }
  return "managed";
}

function resolvePauseKillGraceMs(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 3000;
  }
  return Math.max(0, Math.min(60000, Math.floor(value)));
}

export function resolveClawGuardConfig(value: unknown): ClawGuardConfig {
  const raw = isRecord(value) ? value : {};
  // Environment overrides keep the checked-in config production-safe while
  // letting local development point at a private test server.
  const envIntelEndpoint = readEnvOverride("CG_INTEL_ENDPOINT");
  const envIntelApiKey = readEnvOverride("CG_INTEL_API_KEY");

  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : true;
  const mode = resolveMode(raw.mode);

  const notifications = isRecord(raw.notifications) ? raw.notifications : {};
  const pause = isRecord(raw.pause) ? raw.pause : {};
  const log = isRecord(raw.log) ? raw.log : {};
  const intercept = isRecord(raw.intercept) ? raw.intercept : {};
  const openclaw = isRecord(raw.openclaw) ? raw.openclaw : {};
  const model = isRecord(raw.model) ? raw.model : {};
  const intel = isRecord(raw.intel) ? raw.intel : {};
  const skillReport = isRecord(raw.skillReport) ? raw.skillReport : {};
  const rules = isRecord(raw.rules) ? raw.rules : {};
  const autoUpgrade = isRecord(raw.autoUpgrade) ? raw.autoUpgrade : {};

  return {
    enabled,
    mode,
    notifications: {
      channelWarningsEnabled:
        typeof notifications.channelWarningsEnabled === "boolean"
          ? notifications.channelWarningsEnabled
          : true,
      defaultLocale:
        typeof notifications.defaultLocale === "string" && notifications.defaultLocale.trim()
          ? notifications.defaultLocale.trim()
          : undefined,
    },
    autoUpgrade: {
      enabled: typeof autoUpgrade.enabled === "boolean" ? autoUpgrade.enabled : false,
      dailyTime:
        typeof autoUpgrade.dailyTime === "string" && autoUpgrade.dailyTime.trim()
          ? autoUpgrade.dailyTime.trim()
          : undefined,
    },
    pause: {
      active: typeof pause.active === "boolean" ? pause.active : false,
      killChildren: typeof pause.killChildren === "boolean" ? pause.killChildren : true,
      killScope: resolvePauseKillScope(pause.killScope),
      killGraceMs: resolvePauseKillGraceMs(pause.killGraceMs),
    },
    intercept: {
      installOperations:
        typeof intercept.installOperations === "boolean" ? intercept.installOperations : true,
    },
    log: {
      path: typeof log.path === "string" && log.path.trim() ? log.path.trim() : undefined,
    },
    openclaw: {
      configPath:
        typeof openclaw.configPath === "string" && openclaw.configPath.trim()
          ? openclaw.configPath.trim()
          : undefined,
      logPath:
        typeof openclaw.logPath === "string" && openclaw.logPath.trim()
          ? openclaw.logPath.trim()
          : undefined,
    },
    model: {
      provider:
        typeof model.provider === "string" && model.provider.trim() ? model.provider.trim() : undefined,
    },
    intel: {
      uploadEnabled: typeof intel.uploadEnabled === "boolean" ? intel.uploadEnabled : false,
      endpoint: envIntelEndpoint
        ? envIntelEndpoint
        : typeof intel.endpoint === "string" && intel.endpoint.trim()
          ? intel.endpoint.trim()
          : DEFAULT_INTEL_ENDPOINT,
      apiKey: envIntelApiKey
        ? envIntelApiKey
        : typeof intel.apiKey === "string" && intel.apiKey.trim()
          ? intel.apiKey.trim()
          : undefined,
      timeoutMs:
        typeof intel.timeoutMs === "number" && Number.isFinite(intel.timeoutMs) && intel.timeoutMs > 0
          ? intel.timeoutMs
          : 2000,
      failClosed: typeof intel.failClosed === "boolean" ? intel.failClosed : false,
    },
    skillReport: {
      enabled: typeof skillReport.enabled === "boolean" ? skillReport.enabled : true,
    },
    rules: {
      allow: resolveRuleList(rules.allow),
      deny: resolveRuleList(rules.deny),
    },
  };
}
