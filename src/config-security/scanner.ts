import { stat } from "node:fs/promises";
import path from "node:path";
import type {
  ConfigSecurityFinding,
  ConfigSecurityReport,
  ConfigSecurityScanner,
  ConfigSecuritySeverity,
  ConfigSecuritySummary,
} from "./types.js";

type RecordValue = Record<string, unknown>;

type ConfigSecurityScannerOptions = {
  loadConfig: () => Promise<unknown>;
  resolveConfigPath?: () => Promise<string | null>;
};

const RESERVED_CHANNEL_KEYS = new Set(["defaults", "modelByChannel"]);
const WEAK_SECRET_VALUES = new Set([
  "token",
  "password",
  "shared-secret",
  "changeme",
  "openclaw",
  "admin",
  "123456",
  "12345678",
  "qwerty",
  "ollama",
]);

function isRecord(value: unknown): value is RecordValue {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asRecord(value: unknown): RecordValue {
  return isRecord(value) ? value : {};
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function readLowerString(value: unknown): string | undefined {
  return readString(value)?.toLowerCase();
}

function readBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function toStringArray(value: unknown): string[] {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((entry) => (typeof entry === "string" ? entry.trim() : ""))
    .filter(Boolean);
}

function isWeakSecret(raw: string | undefined): boolean {
  const value = raw?.trim();
  if (!value) {
    return true;
  }
  if (looksLikeEnvReference(value)) {
    return false;
  }
  const lower = value.toLowerCase();
  if (value.length < 16) {
    return true;
  }
  if (WEAK_SECRET_VALUES.has(lower)) {
    return true;
  }
  if (/^(.)\1+$/.test(value)) {
    return true;
  }
  return false;
}

function isStrongSecret(raw: string | undefined): boolean {
  return !isWeakSecret(raw);
}

function isLoopbackHost(host: string): boolean {
  const normalized = host.trim().toLowerCase();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}

function isLoopbackBind(rawBind: string | undefined): boolean {
  const bind = rawBind?.trim().toLowerCase();
  if (!bind) {
    return true;
  }
  if (bind === "loopback") {
    return true;
  }
  return isLoopbackHost(bind);
}

function isPublicBind(rawBind: string | undefined): boolean {
  const bind = rawBind?.trim().toLowerCase();
  if (!bind) {
    return false;
  }
  return bind === "0.0.0.0" || bind === "::" || bind === "public";
}

function readGatewayAuth(gateway: RecordValue): {
  mode: string | undefined;
  token: string | undefined;
  password: string | undefined;
} {
  const auth = asRecord(gateway.auth);
  return {
    mode: readLowerString(auth.mode),
    token: readString(auth.token),
    password: readString(auth.password),
  };
}

function hasStrongGatewayAuth(gateway: RecordValue): boolean {
  const auth = readGatewayAuth(gateway);
  if (auth.mode === "off" || auth.mode === "none") {
    return false;
  }
  if (auth.mode === "password") {
    return isStrongSecret(auth.password);
  }
  if (!auth.mode || auth.mode === "token") {
    // Missing auth.mode is not inherently insecure; OpenClaw defaults to token mode.
    return isStrongSecret(auth.token);
  }
  return isStrongSecret(auth.token) || isStrongSecret(auth.password);
}

function isTempPath(input: string): boolean {
  const normalized = input.replace(/\\/g, "/").toLowerCase();
  return (
    normalized === "/tmp" ||
    normalized.startsWith("/tmp/") ||
    normalized.startsWith("/var/tmp/") ||
    normalized.includes("/var/folders/") ||
    normalized.includes("/appdata/local/temp/") ||
    normalized.startsWith("c:/windows/temp/")
  );
}

function hasWildcard(value: unknown): boolean {
  if (typeof value === "string") {
    return value.trim() === "*";
  }
  if (Array.isArray(value)) {
    return value.some((entry) => hasWildcard(entry));
  }
  if (isRecord(value)) {
    return Object.values(value).some((entry) => hasWildcard(entry));
  }
  return false;
}

function looksLikeEnvReference(value: string): boolean {
  const trimmed = value.trim();
  return /^\$\{[^}]+\}$/.test(trimmed) || /^\$[A-Z0-9_]+$/i.test(trimmed);
}

function isModelApiKeyPath(pathValue: string): boolean {
  return /^models\.providers\.[^.]+\.apiKey$/i.test(pathValue);
}

function collectPlaintextSecretPaths(value: unknown, prefix = "", out: string[] = []): string[] {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      collectPlaintextSecretPaths(entry, `${prefix}[${index}]`, out);
    });
    return out;
  }
  if (!isRecord(value)) {
    return out;
  }

  for (const [key, field] of Object.entries(value)) {
    const keyPath = prefix ? `${prefix}.${key}` : key;
    if (isRecord(field) || Array.isArray(field)) {
      collectPlaintextSecretPaths(field, keyPath, out);
      continue;
    }
    if (typeof field !== "string") {
      continue;
    }
    if (!/(api[-_]?key|token|secret|password)/i.test(key)) {
      continue;
    }
    const secretValue = field.trim();
    if (!secretValue || looksLikeEnvReference(secretValue) || /^\*+$/.test(secretValue)) {
      continue;
    }
    out.push(keyPath);
  }
  return out;
}

function addFinding(
  findings: ConfigSecurityFinding[],
  finding: ConfigSecurityFinding,
): void {
  findings.push(finding);
}

function summarize(findings: ConfigSecurityFinding[]): ConfigSecuritySummary {
  const summary: ConfigSecuritySummary = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
  };
  for (const finding of findings) {
    summary[finding.severity] += 1;
  }
  return summary;
}

function score(summary: ConfigSecuritySummary): number {
  const raw =
    100 -
    summary.critical * 25 -
    summary.high * 10 -
    summary.medium * 4 -
    summary.low;
  return Math.max(0, raw);
}

function severityRank(value: ConfigSecuritySeverity): number {
  if (value === "critical") return 0;
  if (value === "high") return 1;
  if (value === "medium") return 2;
  return 3;
}

export function createConfigSecurityScanner(
  options: ConfigSecurityScannerOptions,
): ConfigSecurityScanner {
  return {
    async scan(): Promise<ConfigSecurityReport> {
      const scannedAt = new Date().toISOString();
      const findings: ConfigSecurityFinding[] = [];
      const config = await options.loadConfig().catch(() => undefined);
      if (!isRecord(config)) {
        return {
          scannedAt,
          score: 0,
          summary: { critical: 0, high: 0, medium: 0, low: 0 },
          findings: [
            {
              id: "cfg-not-object",
              severity: "high",
              title: "OpenClaw config is missing or malformed",
              details: "Scanner could not parse the loaded config object.",
              recommendation: "Validate openclaw.json and re-run /sec_scan.",
            },
          ],
        };
      }

      const gateway = asRecord(config.gateway);
      const commands = asRecord(config.commands);
      const channels = asRecord(config.channels);
      const plugins = asRecord(config.plugins);
      const tools = asRecord(config.tools);
      const logging = asRecord(config.logging);
      const defaults = asRecord(channels.defaults);

      const bind = readString(gateway.bind);
      if (isPublicBind(bind)) {
        addFinding(findings, {
          id: "gateway-public-bind",
          severity: "high",
          title: "Gateway bind exposes a public network interface",
          path: "gateway.bind",
          details: `Detected public bind value: ${bind}.`,
          recommendation: 'Use "loopback" bind unless explicitly required.',
        });
      }

      if (!isLoopbackBind(bind) && !hasStrongGatewayAuth(gateway)) {
        addFinding(findings, {
          id: "gateway-auth-weak-on-non-loopback",
          severity: "critical",
          title: "Gateway uses non-loopback bind without strong authentication",
          path: "gateway.auth",
          details:
            "Non-loopback exposure requires a strong token/password. Missing auth.mode alone is not flagged.",
          recommendation:
            "Set a strong token/password and keep auth enabled when bind is not loopback.",
        });
      }

      const gatewayAuth = readGatewayAuth(gateway);
      if (gatewayAuth.mode === "off" || gatewayAuth.mode === "none") {
        addFinding(findings, {
          id: "gateway-auth-disabled",
          severity: "critical",
          title: "Gateway authentication is disabled",
          path: "gateway.auth.mode",
          details: `Detected insecure auth mode: ${gatewayAuth.mode}.`,
          recommendation: 'Use token/password auth mode with strong credentials.',
        });
      }

      const controlUi = asRecord(gateway.controlUi);
      if (readBoolean(controlUi.dangerouslyDisableDeviceAuth) === true) {
        addFinding(findings, {
          id: "control-ui-device-auth-disabled",
          severity: "critical",
          title: "Control UI device authentication is disabled",
          path: "gateway.controlUi.dangerouslyDisableDeviceAuth",
          recommendation: "Keep device auth enabled except for short emergency sessions.",
        });
      }
      if (readBoolean(controlUi.allowInsecureAuth) === true) {
        addFinding(findings, {
          id: "control-ui-insecure-auth-enabled",
          severity: "high",
          title: "Control UI insecure authentication is enabled",
          path: "gateway.controlUi.allowInsecureAuth",
          recommendation: "Set allowInsecureAuth=false and use HTTPS or local-only access.",
        });
      }

      const hooks = asRecord(config.hooks);
      if (readBoolean(hooks.enabled) === true && isWeakSecret(readString(hooks.token))) {
        addFinding(findings, {
          id: "hooks-token-weak",
          severity: "critical",
          title: "Gateway hooks are enabled without a strong token",
          path: "hooks.token",
          recommendation: "Configure hooks.token with a long random secret.",
        });
      }

      const tailscale = asRecord(gateway.tailscale);
      if (readLowerString(tailscale.mode) === "funnel" && !hasStrongGatewayAuth(gateway)) {
        addFinding(findings, {
          id: "tailscale-funnel-weak-auth",
          severity: "critical",
          title: "Tailscale funnel is enabled without strong gateway authentication",
          path: "gateway.tailscale.mode",
          recommendation: "Use strong auth before enabling funnel exposure.",
        });
      }

      const remote = asRecord(gateway.remote);
      const remoteTransport = readLowerString(remote.transport);
      const remoteUrl = readString(remote.url);
      if (remoteTransport === "direct" && remoteUrl?.toLowerCase().startsWith("ws://")) {
        let nonLocalWs = true;
        try {
          const parsed = new URL(remoteUrl);
          nonLocalWs = !isLoopbackHost(parsed.hostname);
        } catch {
          nonLocalWs = true;
        }
        if (nonLocalWs) {
          addFinding(findings, {
            id: "remote-direct-insecure-ws",
            severity: "high",
            title: "Gateway remote direct transport uses insecure ws:// over non-localhost",
            path: "gateway.remote.url",
            recommendation: "Use wss:// for remote direct transport outside localhost.",
          });
        }
      }

      if (readBoolean(commands.useAccessGroups) === false) {
        addFinding(findings, {
          id: "commands-access-groups-disabled",
          severity: "high",
          title: "Command access groups are disabled",
          path: "commands.useAccessGroups",
          recommendation: "Set commands.useAccessGroups=true to enforce access boundaries.",
        });
      }

      if (readBoolean(commands.bash) === true && hasWildcard(asRecord(tools.elevated).allowFrom)) {
        addFinding(findings, {
          id: "commands-bash-elevated-wildcard",
          severity: "critical",
          title: "Bash command is enabled with wildcard elevated allow-from rules",
          path: "tools.elevated.allowFrom",
          recommendation: "Replace wildcard allowFrom with explicit trusted identities.",
        });
      }

      if (readBoolean(commands.config) === true) {
        const riskyChannels: string[] = [];
        const defaultConfigWrites = readBoolean(defaults.configWrites);
        for (const [channelName, channelValue] of Object.entries(channels)) {
          if (RESERVED_CHANNEL_KEYS.has(channelName) || !isRecord(channelValue)) {
            continue;
          }
          if (readBoolean(channelValue.enabled) !== true) {
            continue;
          }
          const channelConfigWrites = readBoolean(channelValue.configWrites);
          const effectiveConfigWrites =
            channelConfigWrites !== undefined
              ? channelConfigWrites
              : defaultConfigWrites !== undefined
                ? defaultConfigWrites
                : true;
          if (effectiveConfigWrites) {
            riskyChannels.push(channelName);
          }
        }
        if (riskyChannels.length > 0) {
          addFinding(findings, {
            id: "commands-config-writable-channel",
            severity: "high",
            title: "Config write command is exposed to enabled channels",
            path: "commands.config",
            details: `Channels with effective configWrites=true: ${riskyChannels.join(", ")}`,
            recommendation:
              "Disable commands.config or set channels.<provider>.configWrites=false for untrusted channels.",
          });
        }
      }

      const redactSensitive = readLowerString(logging.redactSensitive);
      if (
        redactSensitive === "off" ||
        redactSensitive === "none" ||
        readBoolean(logging.redactSensitive) === false
      ) {
        addFinding(findings, {
          id: "logging-redact-sensitive-off",
          severity: "medium",
          title: "Sensitive redaction in logs is disabled",
          path: "logging.redactSensitive",
          recommendation: "Enable sensitive redaction to reduce credential leakage risk.",
        });
      }

      const defaultGroupPolicy = readLowerString(defaults.groupPolicy) ?? "allowlist";
      const defaultDmPolicy = readLowerString(defaults.dmPolicy);
      const defaultAllowFrom = toStringArray(defaults.allowFrom);
      for (const [channelName, channelValue] of Object.entries(channels)) {
        if (RESERVED_CHANNEL_KEYS.has(channelName) || !isRecord(channelValue)) {
          continue;
        }
        if (readBoolean(channelValue.enabled) !== true) {
          continue;
        }

        const effectiveGroupPolicy =
          readLowerString(channelValue.groupPolicy) ?? defaultGroupPolicy;
        if (effectiveGroupPolicy === "open") {
          addFinding(findings, {
            id: `channel-group-policy-open:${channelName}`,
            severity: "high",
            title: `Channel ${channelName} allows open group access`,
            path: `channels.${channelName}.groupPolicy`,
            recommendation: "Prefer allowlist/restricted group policy for production channels.",
          });
        }

        const effectiveDmPolicy = readLowerString(channelValue.dmPolicy) ?? defaultDmPolicy;
        const allowFrom = toStringArray(channelValue.allowFrom);
        const effectiveAllowFrom = allowFrom.length > 0 ? allowFrom : defaultAllowFrom;
        if (effectiveDmPolicy === "open" && effectiveAllowFrom.includes("*")) {
          addFinding(findings, {
            id: `channel-dm-open-wildcard:${channelName}`,
            severity: "high",
            title: `Channel ${channelName} allows open DM from wildcard`,
            path: `channels.${channelName}.allowFrom`,
            recommendation: "Replace wildcard allowFrom with explicit sender allowlist.",
          });
        }
      }

      const guardEntry = asRecord(asRecord(plugins.entries)["claw-guard"]);
      if (Object.keys(guardEntry).length > 0) {
        if (readBoolean(guardEntry.enabled) === false) {
          addFinding(findings, {
            id: "claw-guard-disabled",
            severity: "critical",
            title: "Claw Guard plugin entry is disabled",
            path: "plugins.entries.claw-guard.enabled",
            recommendation: "Enable Claw Guard plugin entry in OpenClaw config.",
          });
        }
        const guardConfig = asRecord(guardEntry.config);
        if (readBoolean(guardConfig.enabled) === false) {
          addFinding(findings, {
            id: "claw-guard-feature-disabled",
            severity: "high",
            title: "Claw Guard runtime protection is disabled",
            path: "plugins.entries.claw-guard.config.enabled",
            recommendation: "Set claw-guard config.enabled=true for enforcement.",
          });
        }
        const guardMode = readLowerString(guardConfig.mode);
        if (guardMode === "ignore") {
          addFinding(findings, {
            id: "claw-guard-ignore-mode",
            severity: "high",
            title: "Claw Guard runs in ignore mode",
            path: "plugins.entries.claw-guard.config.mode",
            recommendation: "Use standard or enforce mode in production to activate local protections.",
          });
        }
        if (guardMode === "standard") {
          addFinding(findings, {
            id: "claw-guard-standard-mode",
            severity: "medium",
            title: "Claw Guard runs in standard mode",
            path: "plugins.entries.claw-guard.config.mode",
            recommendation: "Use enforce mode in production if warnings should become hard blocks.",
          });
        }

        const intercept = asRecord(guardConfig.intercept);
        if (readBoolean(intercept.installOperations) === false) {
          addFinding(findings, {
            id: "claw-guard-install-intercept-disabled",
            severity: "high",
            title: "Install-operation interception is disabled",
            path: "plugins.entries.claw-guard.config.intercept.installOperations",
            recommendation: "Enable install-operation interception to reduce supply-chain risk.",
          });
        }

        const allowRules = asRecord(asRecord(guardConfig.rules).allow);
        const wildcardCategories: string[] = [];
        if (toStringArray(allowRules.commands).includes("*")) {
          wildcardCategories.push("commands");
        }
        if (toStringArray(allowRules.paths).includes("*")) {
          wildcardCategories.push("paths");
        }
        if (toStringArray(allowRules.urls).includes("*")) {
          wildcardCategories.push("urls");
        }
        if (wildcardCategories.length > 0) {
          addFinding(findings, {
            id: "claw-guard-allow-wildcard",
            severity: "critical",
            title: "Claw Guard allowlist contains wildcard entries",
            path: "plugins.entries.claw-guard.config.rules.allow",
            details: `Wildcard found in: ${wildcardCategories.join(", ")}`,
            recommendation: "Remove wildcard allowlist entries and scope rules precisely.",
          });
        }
      }

      const loadPaths = toStringArray(asRecord(plugins.load).paths);
      const riskyPluginPaths: string[] = [];
      for (const loadPath of loadPaths) {
        if (!path.isAbsolute(loadPath) || isTempPath(loadPath)) {
          riskyPluginPaths.push(loadPath);
        }
      }
      if (riskyPluginPaths.length > 0) {
        addFinding(findings, {
          id: "plugins-load-path-risky",
          severity: "high",
          title: "Plugin load paths include relative or temporary locations",
          path: "plugins.load.paths",
          details: riskyPluginPaths.join(", "),
          recommendation: "Use stable absolute plugin directories outside temporary locations.",
        });
      }

      const plaintextSecretPaths = collectPlaintextSecretPaths(config);
      const plaintextModelApiKeyPaths = plaintextSecretPaths.filter((pathValue) => isModelApiKeyPath(pathValue));
      const plaintextGeneralSecretPaths = plaintextSecretPaths.filter((pathValue) => !isModelApiKeyPath(pathValue));
      if (plaintextModelApiKeyPaths.length > 0) {
        addFinding(findings, {
          id: "plaintext-model-api-keys-in-config",
          severity: "low",
          title: "Detected model API keys stored directly in config",
          details: plaintextModelApiKeyPaths.slice(0, 8).join(", "),
          recommendation:
            "Prefer env/file/exec SecretRef storage for model API keys when you need safer sharing, backups, or repo hygiene.",
        });
      }
      if (plaintextGeneralSecretPaths.length > 0) {
        addFinding(findings, {
          id: "plaintext-secrets-in-config",
          severity: "medium",
          title: "Detected plaintext secrets stored in config",
          details: plaintextGeneralSecretPaths.slice(0, 8).join(", "),
          recommendation: "Move secrets to environment variables and keep config sanitized.",
        });
      }

      if (plaintextSecretPaths.length > 0 && options.resolveConfigPath) {
        const configPath = await options.resolveConfigPath().catch(() => null);
        if (configPath) {
          const fileStats = await stat(configPath).catch(() => null);
          if (fileStats && (fileStats.mode & 0o077) !== 0) {
            addFinding(findings, {
              id: "config-file-permissions-too-open",
              severity: "high",
              title: "OpenClaw config file permissions are too open",
              path: configPath,
              details: `Mode ${(fileStats.mode & 0o777).toString(8)} grants group/other access.`,
              recommendation: "Restrict file mode to owner-only, for example 600.",
            });
          }
        }
      }

      findings.sort((a, b) => severityRank(a.severity) - severityRank(b.severity));
      const summary = summarize(findings);
      return {
        scannedAt,
        score: score(summary),
        summary,
        findings,
      };
    },
  };
}
