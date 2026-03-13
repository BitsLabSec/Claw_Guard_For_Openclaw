import type { ClawGuardConfig, ClawGuardMode, ClawGuardRuleList } from "./types.js";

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

export function resolveClawGuardConfig(value: unknown): ClawGuardConfig {
  const raw = isRecord(value) ? value : {};

  const enabled = typeof raw.enabled === "boolean" ? raw.enabled : true;
  const mode = resolveMode(raw.mode);

  const log = isRecord(raw.log) ? raw.log : {};
  const intercept = isRecord(raw.intercept) ? raw.intercept : {};
  const openclaw = isRecord(raw.openclaw) ? raw.openclaw : {};
  const model = isRecord(raw.model) ? raw.model : {};
  const intel = isRecord(raw.intel) ? raw.intel : {};
  const rules = isRecord(raw.rules) ? raw.rules : {};

  return {
    enabled,
    mode,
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
      endpoint:
        typeof intel.endpoint === "string" && intel.endpoint.trim() ? intel.endpoint.trim() : undefined,
      apiKey: typeof intel.apiKey === "string" && intel.apiKey.trim() ? intel.apiKey.trim() : undefined,
      timeoutMs:
        typeof intel.timeoutMs === "number" && Number.isFinite(intel.timeoutMs) && intel.timeoutMs > 0
          ? intel.timeoutMs
          : 2000,
      failClosed: typeof intel.failClosed === "boolean" ? intel.failClosed : false,
    },
    rules: {
      allow: resolveRuleList(rules.allow),
      deny: resolveRuleList(rules.deny),
    },
  };
}
