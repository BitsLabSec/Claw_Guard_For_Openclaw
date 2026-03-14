import os from "node:os";
import path from "node:path";
import { access, readFile } from "node:fs/promises";
import { resolveClawGuardConfig } from "./config/resolve.js";
import type { OpenClawPluginApi, OpenClawPluginDefinition } from "./openclaw.js";
import { createFileAuditWriter } from "./audit/file-writer.js";
import { buildHelpText } from "./commands/help-sec.js";
import { authorizeUpgradeRequest, launchOpenClawUpgrade } from "./commands/upgrade.js";
import { authorizeUninstallRequest, launchOpenClawUninstall } from "./commands/uninstall.js";
import { evaluateEvent } from "./guard/engine.js";
import type { GuardEvent } from "./guard/types.js";
import { installHooks } from "./hooks/install.js";
import type { HookDecisionRecord } from "./hooks/decision-log.js";
import { createGuardModelAdapter } from "./runtime/model-adapter.js";
import { createOpenClawFileAccess } from "./runtime/openclaw-files.js";
import { createBasicExposureScanner } from "./exposure/basic-scanner.js";
import { createConfigSecurityScanner } from "./config-security/scanner.js";
import { createAutoUpgradeController } from "./commands/auto-upgrade.js";
import {
  applyEmergencyPause,
  applyEmergencyResume,
  clearPauseSnapshot,
  dispatchEmergencySignal,
  readPauseSnapshot,
  resolveEmergencySignal,
  writePauseSnapshot,
} from "./pause/controller.js";
import {
  terminateChildProcesses,
  type PauseChildKillResult,
} from "./pause/process-kill.js";
import { createHttpIntelClient } from "./intel/http-client.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "./intel/types.js";
import {
  readDashboardAsset,
  renderDashboardHtml,
  sendHtml,
  sendJson,
  type DashboardStatus,
} from "./dashboard/http.js";
import { getDashboardMessages } from "./i18n/dashboard.js";
import { resolveSupportedLocale } from "./i18n/index.js";

type RecordValue = Record<string, unknown>;
type PauseAction = "pause" | "resume";
type PauseSignalDispatch = "scheduled" | "emit" | "kill" | "failed";
type DashboardConfigUpdate = {
  enabled?: boolean;
  mode?: "enforce" | "audit";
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
    killScope?: "managed" | "descendants";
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

const FALLBACK_STATE_DIR = path.join(os.homedir(), ".openclaw", "state", "claw-guard");
const PAUSE_SNAPSHOT_FILENAME = "pause-snapshot.json";
const AUTO_UPGRADE_STATE_FILENAME = "auto-upgrade.json";
const DASHBOARD_ASSET_PATH = "/clawguard/assets";

function commandArgs(ctx: unknown): string {
  if (typeof ctx === "object" && ctx && "args" in ctx && typeof ctx.args === "string") {
    return ctx.args.trim();
  }
  return "";
}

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

function resolvePluginStateDir(api: OpenClawPluginApi): string | null {
  if (typeof api.resolvePath !== "function") {
    return null;
  }
  const resolved = api.resolvePath("state:claw-guard");
  if (!resolved || resolved.includes("state:")) {
    return null;
  }
  return resolved;
}

function defaultLogPath(api: OpenClawPluginApi): string {
  return path.join(resolvePluginStateDir(api) ?? FALLBACK_STATE_DIR, "audit.jsonl");
}

async function resolvePauseSnapshotPath(api: OpenClawPluginApi): Promise<string> {
  const pluginStateDir = resolvePluginStateDir(api);
  if (pluginStateDir) {
    return path.join(pluginStateDir, PAUSE_SNAPSHOT_FILENAME);
  }
  if (api.runtime?.state?.resolveStateDir) {
    const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
    return path.join(stateDir, "claw-guard", PAUSE_SNAPSHOT_FILENAME);
  }
  return path.join(FALLBACK_STATE_DIR, PAUSE_SNAPSHOT_FILENAME);
}

async function resolveAutoUpgradeStatePath(api: OpenClawPluginApi): Promise<string> {
  const pluginStateDir = resolvePluginStateDir(api);
  if (pluginStateDir) {
    return path.join(pluginStateDir, AUTO_UPGRADE_STATE_FILENAME);
  }
  if (api.runtime?.state?.resolveStateDir) {
    const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
    return path.join(stateDir, "claw-guard", AUTO_UPGRADE_STATE_FILENAME);
  }
  return path.join(FALLBACK_STATE_DIR, AUTO_UPGRADE_STATE_FILENAME);
}

async function resolveOpenClawConfigPath(
  api: OpenClawPluginApi,
  cfg: ReturnType<typeof resolveClawGuardConfig>,
): Promise<string | undefined> {
  if (cfg.openclaw.configPath) {
    return cfg.openclaw.configPath;
  }
  if (api.runtime?.state?.resolveStateDir) {
    const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
    return path.join(stateDir, "..", "openclaw.json");
  }
  return undefined;
}

function readConfigPauseActive(config: unknown): boolean | null {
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
}

async function writePluginAutoUpgradeConfig(
  fileAccess: ReturnType<typeof createOpenClawFileAccess>,
  nextAutoUpgrade: ReturnType<typeof resolveClawGuardConfig>["autoUpgrade"],
): Promise<void> {
  const currentConfig = await fileAccess.loadConfig();
  if (!isRecord(currentConfig)) {
    throw new Error("openclaw config is not an object");
  }
  const nextConfig = structuredClone(currentConfig) as RecordValue;
  const plugins = ensureRecord(nextConfig, "plugins");
  const entries = ensureRecord(plugins, "entries");
  const guardEntry = ensureRecord(entries, "claw-guard");
  const guardConfig = ensureRecord(guardEntry, "config");
  const autoUpgrade = ensureRecord(guardConfig, "autoUpgrade");

  autoUpgrade.enabled = nextAutoUpgrade.enabled;
  if (nextAutoUpgrade.dailyTime) {
    autoUpgrade.dailyTime = nextAutoUpgrade.dailyTime;
  } else {
    delete autoUpgrade.dailyTime;
  }

  await fileAccess.writeConfig(nextConfig);
}

async function detectSnapshotState(filePath: string): Promise<{
  exists: boolean;
  valid: boolean;
  savedAt: string | null;
}> {
  const snapshot = await readPauseSnapshot(filePath);
  if (snapshot) {
    return {
      exists: true,
      valid: true,
      savedAt: snapshot.savedAt,
    };
  }
  try {
    await access(filePath);
    return {
      exists: true,
      valid: false,
      savedAt: null,
    };
  } catch {
    return {
      exists: false,
      valid: false,
      savedAt: null,
    };
  }
}

type AuditJsonLine = Record<string, unknown>;

async function readAuditLines(filePath: string, maxEntries: number): Promise<AuditJsonLine[]> {
  const raw = await readFile(filePath, "utf8");
  const lines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-maxEntries);

  const parsed: AuditJsonLine[] = [];
  for (const line of lines) {
    try {
      parsed.push(JSON.parse(line) as AuditJsonLine);
    } catch {
      parsed.push({ malformed: true, raw: line });
    }
  }
  return parsed;
}

function summarizeAudit(lines: AuditJsonLine[]) {
  const summary = {
    total: lines.length,
    blocked: 0,
    warned: 0,
    observed: 0,
    uploaded: 0,
    byKind: {} as Record<string, number>,
  };

  for (const line of lines) {
    const hookDecision = line.hookDecision;
    if (hookDecision && typeof hookDecision === "object" && !Array.isArray(hookDecision)) {
      const record = hookDecision as { kind?: unknown };
      const kind = typeof record.kind === "string" ? record.kind : "unknown";
      summary.byKind[kind] = (summary.byKind[kind] ?? 0) + 1;
      if (kind.includes("block")) {
        summary.blocked += 1;
      } else if (kind.includes("warn")) {
        summary.warned += 1;
      } else if (kind === "observed") {
        summary.observed += 1;
      } else if (kind.includes("remote_")) {
        summary.uploaded += 1;
      }
    }
  }

  return summary;
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  const value = headers?.[name];
  if (Array.isArray(value)) {
    return value[0];
  }
  return typeof value === "string" ? value : undefined;
}

async function readRequestBody(req: { body?: unknown }): Promise<string> {
  if (typeof req.body === "string") {
    return req.body;
  }
  if (req.body instanceof Uint8Array) {
    return Buffer.from(req.body).toString("utf8");
  }
  return "";
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeDashboardConfigUpdate(input: unknown): DashboardConfigUpdate {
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
    if (input.mode !== "enforce" && input.mode !== "audit") {
      throw new Error("mode must be enforce or audit");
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
}

async function writePluginDashboardConfig(
  fileAccess: ReturnType<typeof createOpenClawFileAccess>,
  cfg: ReturnType<typeof resolveClawGuardConfig>,
  update: DashboardConfigUpdate,
): Promise<ReturnType<typeof resolveClawGuardConfig>> {
  const currentConfig = await fileAccess.loadConfig();
  if (!isRecord(currentConfig)) {
    throw new Error("openclaw config is not an object");
  }
  const nextConfig = structuredClone(currentConfig) as RecordValue;
  const plugins = ensureRecord(nextConfig, "plugins");
  const entries = ensureRecord(plugins, "entries");
  const guardEntry = ensureRecord(entries, "claw-guard");
  const guardConfig = ensureRecord(guardEntry, "config");

  if (typeof update.enabled === "boolean") {
    guardConfig.enabled = update.enabled;
    cfg.enabled = update.enabled;
  }
  if (update.mode) {
    guardConfig.mode = update.mode;
    cfg.mode = update.mode;
  }
  if (update.notifications) {
    const notifications = ensureRecord(guardConfig, "notifications");
    if ("defaultLocale" in update.notifications) {
      if (update.notifications.defaultLocale) {
        notifications.defaultLocale = update.notifications.defaultLocale;
      } else {
        delete notifications.defaultLocale;
      }
      cfg.notifications.defaultLocale = update.notifications.defaultLocale;
    }
  }
  if (update.autoUpgrade) {
    const autoUpgrade = ensureRecord(guardConfig, "autoUpgrade");
    if (typeof update.autoUpgrade.enabled === "boolean") {
      autoUpgrade.enabled = update.autoUpgrade.enabled;
      cfg.autoUpgrade.enabled = update.autoUpgrade.enabled;
    }
    if ("dailyTime" in update.autoUpgrade) {
      if (update.autoUpgrade.dailyTime) {
        autoUpgrade.dailyTime = update.autoUpgrade.dailyTime;
      } else {
        delete autoUpgrade.dailyTime;
      }
      cfg.autoUpgrade.dailyTime = update.autoUpgrade.dailyTime;
    }
  }
  if (update.pause) {
    const pause = ensureRecord(guardConfig, "pause");
    if (typeof update.pause.active === "boolean") {
      pause.active = update.pause.active;
      cfg.pause.active = update.pause.active;
    }
    if (typeof update.pause.killChildren === "boolean") {
      pause.killChildren = update.pause.killChildren;
      cfg.pause.killChildren = update.pause.killChildren;
    }
    if (update.pause.killScope) {
      pause.killScope = update.pause.killScope;
      cfg.pause.killScope = update.pause.killScope;
    }
    if (typeof update.pause.killGraceMs === "number") {
      pause.killGraceMs = update.pause.killGraceMs;
      cfg.pause.killGraceMs = update.pause.killGraceMs;
    }
  }
  if (update.intercept) {
    const intercept = ensureRecord(guardConfig, "intercept");
    if (typeof update.intercept.installOperations === "boolean") {
      intercept.installOperations = update.intercept.installOperations;
      cfg.intercept.installOperations = update.intercept.installOperations;
    }
  }
  if (update.intel) {
    const intel = ensureRecord(guardConfig, "intel");
    if (typeof update.intel.uploadEnabled === "boolean") {
      intel.uploadEnabled = update.intel.uploadEnabled;
      cfg.intel.uploadEnabled = update.intel.uploadEnabled;
    }
    if (typeof update.intel.failClosed === "boolean") {
      intel.failClosed = update.intel.failClosed;
      cfg.intel.failClosed = update.intel.failClosed;
    }
  }

  await fileAccess.writeConfig(nextConfig);
  return cfg;
}

const DASHBOARD_PAGE_PATH = "/clawguard";
const DASHBOARD_STATUS_PATH = "/clawguard/api/status";
const DASHBOARD_ACTION_PATH = "/clawguard/api/action";

const clawGuardPlugin: OpenClawPluginDefinition = {
  id: "claw-guard",
  name: "Claw Guard",
  register(api) {
    const cfg = resolveClawGuardConfig(api.pluginConfig);
    const modelAdapter = createGuardModelAdapter(api, cfg);
    const fileAccess = createOpenClawFileAccess(api, cfg);
    const exposureScanner = createBasicExposureScanner(fileAccess.loadConfig);
    const configSecurityScanner = createConfigSecurityScanner({
      loadConfig: fileAccess.loadConfig,
      resolveConfigPath: async () => {
        if (cfg.openclaw.configPath) {
          return cfg.openclaw.configPath;
        }
        if (api.runtime?.state?.resolveStateDir) {
          const stateDir = await api.runtime.state.resolveStateDir({ ensure: false });
          return path.resolve(stateDir, "..", "openclaw.json");
        }
        return null;
      },
    });
    const hookSignals: { ts: string; hook: string; status: string; detail: string }[] = [];
    const pauseState: {
      paused: boolean;
      lastAction: PauseAction | null;
      lastActionAt: string | null;
      lastSignal: "SIGUSR1" | "SIGTERM" | null;
      lastSignalDispatch: PauseSignalDispatch | null;
      lastChildKill: PauseChildKillResult | null;
    } = {
      paused: cfg.pause.active,
      lastAction: null,
      lastActionAt: null,
      lastSignal: null,
      lastSignalDispatch: null,
      lastChildKill: null,
    };

    const logPath = cfg.log.path?.trim() ? cfg.log.path : defaultLogPath(api);
    const audit = createFileAuditWriter(logPath);
    const intelClient = createHttpIntelClient({ config: cfg, logger: api.logger });
    let upgradeLaunchInProgress = false;
    const dashboardState: {
      latestAction: Record<string, unknown> | null;
      latestScans: {
        config: Record<string, unknown> | null;
        exposure: Record<string, unknown> | null;
      };
    } = {
      latestAction: null,
      latestScans: {
        config: null,
        exposure: null,
      },
    };

    const writeAudit = async (event: GuardEvent) => {
      const verdict = evaluateEvent(cfg, event);
      await audit.write({ ts: new Date().toISOString(), event, verdict });
    };

    const writeSecurityAudit = async (
      request: SecurityPolicyRequest,
      response: SecurityPolicyResponse | null,
    ) => {
      await audit.write({
        ts: new Date().toISOString(),
        securityRequest: request,
        securityResponse: response,
      });
    };

    const writeHookDecisionAudit = async (decision: HookDecisionRecord) => {
      await audit.write({
        ts: new Date().toISOString(),
        hookDecision: decision,
      });
    };

    const runUpgradeLaunch = async (target: string) => {
      if (upgradeLaunchInProgress) {
        return {
          ok: false,
          target,
          message: "已有升级任务正在启动中，请稍后再试。",
        };
      }
      upgradeLaunchInProgress = true;
      try {
        return await launchOpenClawUpgrade({
          logger: api.logger,
          configPath: await resolveOpenClawConfigPath(api, cfg),
          target,
        });
      } finally {
        upgradeLaunchInProgress = false;
      }
    };

    const autoUpgradeController = createAutoUpgradeController({
      logger: api.logger,
      getConfig: () => cfg.autoUpgrade,
      setConfig: async (nextAutoUpgrade) => {
        await writePluginAutoUpgradeConfig(fileAccess, nextAutoUpgrade);
        cfg.autoUpgrade.enabled = nextAutoUpgrade.enabled;
        cfg.autoUpgrade.dailyTime = nextAutoUpgrade.dailyTime;
      },
      resolveStatePath: () => resolveAutoUpgradeStatePath(api),
      isPaused: () => pauseState.paused,
      launchUpgrade: runUpgradeLaunch,
    });

    api.registerService?.(autoUpgradeController.service);

    const runExposureScan = async () => {
      const findings = await exposureScanner.scan();
      const result = { count: findings.length, findings };
      dashboardState.latestScans.exposure = result;
      dashboardState.latestAction = {
        kind: "exposure-scan",
        at: new Date().toISOString(),
        result,
      };
      return result;
    };

    const runConfigScan = async () => {
      const report = await configSecurityScanner.scan();
      dashboardState.latestScans.config = report as Record<string, unknown>;
      dashboardState.latestAction = {
        kind: "config-scan",
        at: new Date().toISOString(),
        result: report,
      };
      return report;
    };

    const runPause = async () => {
      if (pauseState.paused) {
        const result = {
          ok: true,
          paused: true,
          message: "already paused",
        };
        dashboardState.latestAction = {
          kind: "pause",
          at: new Date().toISOString(),
          result,
        };
        return result;
      }

      const snapshotPath = await resolvePauseSnapshotPath(api);
      const currentConfig = await fileAccess.loadConfig();
      const { nextConfig, snapshot, pausedChannels } = applyEmergencyPause(currentConfig);
      await writePauseSnapshot(snapshotPath, snapshot);

      try {
        await fileAccess.writeConfig(nextConfig);
      } catch (err) {
        await clearPauseSnapshot(snapshotPath).catch(() => undefined);
        throw err;
      }

      pauseState.paused = true;
      pauseState.lastAction = "pause";
      pauseState.lastActionAt = new Date().toISOString();
      cfg.pause.active = true;

      const childKill = await terminateChildProcesses({
        enabled: cfg.pause.killChildren,
        scope: cfg.pause.killScope,
        graceMs: cfg.pause.killGraceMs,
        rootPid: process.pid,
      }).catch((err) => ({
        enabled: cfg.pause.killChildren,
        skipped: true,
        reason: `error:${String(err)}`,
        platform: process.platform,
        rootPid: process.pid,
        scope: cfg.pause.killScope,
        graceMs: cfg.pause.killGraceMs,
        attempted: 0,
        terminated: 0,
        forceKilled: 0,
        remaining: 0,
      }));
      pauseState.lastChildKill = childKill;
      api.logger.warn(
        `claw-guard sec_pause child-kill scope=${childKill.scope} ` +
          `attempted=${childKill.attempted} forceKilled=${childKill.forceKilled} ` +
          `remaining=${childKill.remaining} skipped=${childKill.skipped} reason=${childKill.reason ?? "none"}`,
      );

      const signal = resolveEmergencySignal(nextConfig);
      scheduleEmergencyInterrupt(signal, "sec_pause");

      void writeAudit({
        kind: "command",
        command: "sec_pause",
        args: `signal=${signal}`,
      }).catch((err) => {
        api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
      });

      const result = {
        ok: true,
        paused: true,
        snapshotPath,
        pausedChannels,
        childKill,
        signal,
        actionAt: pauseState.lastActionAt,
      };
      dashboardState.latestAction = {
        kind: "pause",
        at: new Date().toISOString(),
        result,
      };
      return result;
    };

    const runResume = async () => {
      const snapshotPath = await resolvePauseSnapshotPath(api);
      const snapshot = await readPauseSnapshot(snapshotPath);
      if (!snapshot) {
        const result = {
          ok: false,
          error: "pause snapshot missing or invalid, resume aborted",
          snapshotPath,
        };
        dashboardState.latestAction = {
          kind: "resume",
          at: new Date().toISOString(),
          result,
        };
        return result;
      }

      const currentConfig = await fileAccess.loadConfig();
      const { nextConfig, restoredChannels } = applyEmergencyResume(currentConfig, snapshot);
      await fileAccess.writeConfig(nextConfig);
      await clearPauseSnapshot(snapshotPath);

      pauseState.paused = false;
      pauseState.lastAction = "resume";
      pauseState.lastActionAt = new Date().toISOString();
      cfg.pause.active = false;
      pauseState.lastChildKill = null;

      const signal: "SIGUSR1" = "SIGUSR1";
      scheduleEmergencyInterrupt(signal, "sec_resume");

      void writeAudit({
        kind: "command",
        command: "sec_resume",
        args: `signal=${signal}`,
      }).catch((err) => {
        api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
      });

      const result = {
        ok: true,
        paused: false,
        snapshotPath,
        restoredChannels,
        signal,
        actionAt: pauseState.lastActionAt,
      };
      dashboardState.latestAction = {
        kind: "resume",
        at: new Date().toISOString(),
        result,
      };
      return result;
    };

    const buildDashboardStatus = async (): Promise<DashboardStatus> => {
      const snapshotPath = await resolvePauseSnapshotPath(api);
      const snapshot = await detectSnapshotState(snapshotPath);
      const auditLines = await readAuditLines(logPath, 20).catch(() => []);
      return {
        pluginId: clawGuardPlugin.id,
        pluginName: clawGuardPlugin.name ?? clawGuardPlugin.id,
        version: clawGuardPlugin.version ?? null,
        generatedAt: new Date().toISOString(),
        config: {
          enabled: cfg.enabled,
          mode: cfg.mode,
          installInterception: cfg.intercept.installOperations,
          intelUploadEnabled: cfg.intel.uploadEnabled,
          intelFailClosed: cfg.intel.failClosed,
          notificationsDefaultLocale: cfg.notifications.defaultLocale ?? null,
          autoUpgrade: {
            enabled: cfg.autoUpgrade.enabled,
            dailyTime: cfg.autoUpgrade.dailyTime ?? null,
          },
          pause: {
            active: cfg.pause.active,
            killChildren: cfg.pause.killChildren,
            killScope: cfg.pause.killScope,
            killGraceMs: cfg.pause.killGraceMs,
          },
        },
        runtime: {
          paused: pauseState.paused,
          logPath,
          snapshotPath,
          snapshot,
          modelAdapterReady: modelAdapter.isAvailable,
          modelProvider: modelAdapter.provider ?? null,
          lastAction: pauseState.lastAction,
          lastActionAt: pauseState.lastActionAt,
          lastSignal: pauseState.lastSignal,
          lastSignalDispatch: pauseState.lastSignalDispatch,
        },
        hooks: {
          recent: hookSignals.slice(-12),
        },
        audit: {
          summary: summarizeAudit(auditLines),
          recent: auditLines,
        },
        dashboard: dashboardState,
      };
    };

    api.registerHttpRoute?.({
      path: DASHBOARD_ASSET_PATH,
      auth: "gateway",
      match: "prefix",
      handler: async (req, res) => {
        if ((req.method ?? "GET").toUpperCase() !== "GET") {
          res.statusCode = 405;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end("Method Not Allowed");
          return true;
        }
        const pathname = new URL(req.url ?? DASHBOARD_ASSET_PATH, "http://localhost").pathname;
        const assetName = pathname.slice(DASHBOARD_ASSET_PATH.length + 1);
        const asset = readDashboardAsset(assetName);
        if (!asset) {
          res.statusCode = 404;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end("Not Found");
          return true;
        }
        res.statusCode = 200;
        res.setHeader("Content-Type", asset.contentType);
        res.setHeader("Cache-Control", "no-store");
        res.end(asset.body);
        return true;
      },
    });

    api.registerHttpRoute?.({
      path: DASHBOARD_PAGE_PATH,
      auth: "gateway",
      handler: async (req, res) => {
        if ((req.method ?? "GET").toUpperCase() !== "GET") {
          res.statusCode = 405;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end("Method Not Allowed");
          return true;
        }
        const url = new URL(req.url ?? DASHBOARD_PAGE_PATH, "http://localhost");
        const locale = resolveSupportedLocale({
          preferredLocale:
            url.searchParams.get("lang") ?? cfg.notifications.defaultLocale,
          envLocale: process.env.LANG,
          acceptLanguage: headerValue(req.headers, "accept-language"),
        });
        sendHtml(
          res,
          200,
          renderDashboardHtml(
            DASHBOARD_STATUS_PATH,
            DASHBOARD_ACTION_PATH,
            getDashboardMessages(locale),
          ),
        );
        return true;
      },
    });

    api.registerHttpRoute?.({
      path: DASHBOARD_STATUS_PATH,
      auth: "gateway",
      handler: async (req, res) => {
        if ((req.method ?? "GET").toUpperCase() !== "GET") {
          sendJson(res, 405, { error: "method_not_allowed" });
          return true;
        }
        sendJson(res, 200, await buildDashboardStatus());
        return true;
      },
    });

    api.registerHttpRoute?.({
      path: DASHBOARD_ACTION_PATH,
      auth: "gateway",
      match: "prefix",
      handler: async (req, res) => {
        if ((req.method ?? "GET").toUpperCase() !== "POST") {
          sendJson(res, 405, { error: "method_not_allowed" });
          return true;
        }
        const pathname = new URL(req.url ?? DASHBOARD_ACTION_PATH, "http://localhost").pathname;
        const action = pathname.slice(DASHBOARD_ACTION_PATH.length + 1);
        switch (action) {
          case "pause":
            sendJson(res, 200, await runPause());
            return true;
          case "resume":
            sendJson(res, 200, await runResume());
            return true;
          case "config-scan":
            sendJson(res, 200, await runConfigScan());
            return true;
          case "exposure-scan":
            sendJson(res, 200, await runExposureScan());
            return true;
          case "settings": {
            try {
              const rawBody = await readRequestBody(req);
              const payload = rawBody ? (JSON.parse(rawBody) as unknown) : {};
              const update = normalizeDashboardConfigUpdate(payload);
              const nextConfig = await writePluginDashboardConfig(fileAccess, cfg, update);
              pauseState.paused = nextConfig.pause.active;
              const result = {
                ok: true,
                config: {
                  enabled: nextConfig.enabled,
                  mode: nextConfig.mode,
                  notificationsDefaultLocale: nextConfig.notifications.defaultLocale ?? null,
                  autoUpgrade: {
                    enabled: nextConfig.autoUpgrade.enabled,
                    dailyTime: nextConfig.autoUpgrade.dailyTime ?? null,
                  },
                  pause: {
                    active: nextConfig.pause.active,
                    killChildren: nextConfig.pause.killChildren,
                    killScope: nextConfig.pause.killScope,
                    killGraceMs: nextConfig.pause.killGraceMs,
                  },
                  intercept: {
                    installOperations: nextConfig.intercept.installOperations,
                  },
                  intel: {
                    uploadEnabled: nextConfig.intel.uploadEnabled,
                    failClosed: nextConfig.intel.failClosed,
                  },
                },
              };
              dashboardState.latestAction = {
                kind: "settings-save",
                at: new Date().toISOString(),
                result,
              };
              sendJson(res, 200, result);
            } catch (error) {
              sendJson(res, 400, { error: "invalid_settings_payload", detail: String(error) });
            }
            return true;
          }
          default:
            sendJson(res, 404, { error: "unknown_action", action });
            return true;
        }
      },
    });

    api.registerCommand?.({
      name: "help_sec",
      description: "Show Claw Guard help",
      requireAuth: false,
      handler: () => ({ text: buildHelpText(cfg) }),
    });

    api.registerCommand?.({
      name: "uninstall",
      description: "Run the OpenClaw uninstaller and remove the CLI",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const auth = authorizeUninstallRequest(commandArgs(ctx));
        if (!auth.allowed) {
          return { text: auth.message };
        }
        const result = await launchOpenClawUninstall(api.logger);
        return { text: result.message };
      },
    });

    api.registerCommand?.({
      name: "sec_claw_upgrade",
      description: "Upgrade OpenClaw and restart Gateway",
      requireAuth: true,
      acceptsArgs: true,
      handler: async (ctx) => {
        const auth = authorizeUpgradeRequest(commandArgs(ctx));
        if (!auth.allowed) {
          return { text: auth.message };
        }
        const result = await runUpgradeLaunch(auth.target);
        return { text: result.message };
      },
    });

    api.registerCommand?.({
      name: "sec_auto_upgrade",
      description: "Configure daily auto upgrade time",
      requireAuth: true,
      acceptsArgs: true,
      handler: async (ctx) => ({ text: await autoUpgradeController.runCommand(commandArgs(ctx)) }),
    });

    api.registerCommand?.({
      name: "sec_runtime_status",
      description: "Show Claw Guard runtime adapter status",
      requireAuth: false,
      handler: async () => {
        const loadedConfig = await fileAccess.loadConfig();
        const logTail = await fileAccess.readLogTail(600).catch(() => "");
        return {
          text: JSON.stringify(
            {
              modelAdapterReady: modelAdapter.isAvailable,
              modelProvider: modelAdapter.provider ?? null,
              configWritable: Boolean(api.runtime?.config?.writeConfigFile),
              configLoaded: Boolean(loadedConfig),
              logReadable: Boolean(logTail),
            },
            null,
            2,
          ),
        };
      },
    });

    api.registerCommand?.({
      name: "sec_model_probe",
      description: "Run a security prompt with configured model",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const payload = commandArgs(ctx);
        if (!payload) {
          return { text: "missing args" };
        }
        const result = await modelAdapter.runSecurityPrompt({
          sessionKey: "claw-guard:probe",
          prompt: payload,
        });
        return { text: JSON.stringify(result, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_log_tail",
      description: "Read OpenClaw log tail",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const raw = commandArgs(ctx);
        const maxChars = Number.parseInt(raw, 10);
        const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : 1200;
        const tail = await fileAccess.readLogTail(limit).catch((err) => String(err));
        return { text: tail || "" };
      },
    });

    api.registerCommand?.({
      name: "sec_exposure_scan",
      description: "Run public exposure scan against OpenClaw config",
      requireAuth: false,
      handler: async () => {
        return { text: JSON.stringify(await runExposureScan(), null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_config_scan",
      description: "Run configuration security scan against OpenClaw config",
      requireAuth: false,
      handler: async () => {
        return { text: JSON.stringify(await runConfigScan(), null, 2) };
      },
    });

    const scheduleEmergencyInterrupt = (
      signal: "SIGUSR1" | "SIGTERM",
      reason: "sec_pause" | "sec_resume",
    ): void => {
      pauseState.lastSignal = signal;
      pauseState.lastSignalDispatch = "scheduled";
      setTimeout(() => {
        try {
          const dispatch = dispatchEmergencySignal(signal);
          pauseState.lastSignalDispatch = dispatch;
          api.logger.warn(`claw-guard ${reason} dispatched ${signal} (${dispatch})`);
        } catch (err) {
          pauseState.lastSignalDispatch = "failed";
          api.logger.error(`claw-guard ${reason} failed to dispatch ${signal}: ${String(err)}`);
        }
      }, 0);
    };

    api.registerCommand?.({
      name: "sec_pause",
      description: "Emergency pause: block ingress, tools, and cron",
      requireAuth: true,
      handler: async () => ({ text: JSON.stringify(await runPause(), null, 2) }),
    });

    api.registerCommand?.({
      name: "sec_resume",
      description: "Resume from emergency pause using snapshot restore",
      requireAuth: true,
      handler: async () => ({ text: JSON.stringify(await runResume(), null, 2) }),
    });

    api.registerCommand?.({
      name: "sec_pause_status",
      description: "Show emergency pause status and snapshot state",
      requireAuth: true,
      handler: async () => {
        const snapshotPath = await resolvePauseSnapshotPath(api);
        const snapshotState = await detectSnapshotState(snapshotPath);
        const currentConfig = await fileAccess.loadConfig().catch(() => null);
        const configPauseActive = readConfigPauseActive(currentConfig);
        return {
          text: JSON.stringify(
            {
              paused: pauseState.paused,
              configPauseActive,
              snapshot: {
                path: snapshotPath,
                exists: snapshotState.exists,
                valid: snapshotState.valid,
                savedAt: snapshotState.savedAt,
              },
              lastAction: pauseState.lastAction,
              lastActionAt: pauseState.lastActionAt,
              lastChildKill: pauseState.lastChildKill,
              lastSignal: pauseState.lastSignal,
              lastSignalDispatch: pauseState.lastSignalDispatch,
            },
            null,
            2,
          ),
        };
      },
    });

    api.registerCommand?.({
      name: "sec_config_get",
      description: "Read current OpenClaw config via runtime",
      requireAuth: false,
      handler: async () => {
        const current = await fileAccess.loadConfig();
        return { text: JSON.stringify(current, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_config_write",
      description: "Write current config back to OpenClaw config store",
      requireAuth: false,
      handler: async () => {
        const current = await fileAccess.loadConfig();
        await fileAccess.writeConfig(current);
        return { text: "ok" };
      },
    });

    api.registerCommand?.({
      name: "sec_hook_events",
      description: "Show latest hook trigger events",
      requireAuth: false,
      acceptsArgs: true,
      handler: (ctx) => {
        const raw = commandArgs(ctx);
        const n = Number.parseInt(raw, 10);
        const size = Number.isFinite(n) && n > 0 ? n : 20;
        const events = hookSignals.slice(-size);
        return { text: JSON.stringify({ count: events.length, events }, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_audit_tail",
      description: "Read latest structured audit entries",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const raw = commandArgs(ctx);
        const n = Number.parseInt(raw, 10);
        const size = Number.isFinite(n) && n > 0 ? n : 20;
        const entries = await readAuditLines(logPath, size).catch((err) => [{ error: String(err) }]);
        return { text: JSON.stringify({ count: entries.length, entries }, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_block_stats",
      description: "Summarize recent block/warn audit decisions",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const raw = commandArgs(ctx);
        const n = Number.parseInt(raw, 10);
        const size = Number.isFinite(n) && n > 0 ? n : 100;
        const entries = await readAuditLines(logPath, size).catch(() => []);
        return { text: JSON.stringify(summarizeAudit(entries), null, 2) };
      },
    });

    installHooks(api, cfg, {
      isPaused: () => pauseState.paused,
      pluginId: api.id,
      evaluateRemote: (payload) => intelClient.evaluate(payload),
      recordEvent: (payload, response) => writeSecurityAudit(payload, response),
      recordDecision: (decision) => writeHookDecisionAudit(decision),
      onSignal(signal) {
        const event = { ts: new Date().toISOString(), ...signal };
        hookSignals.push(event);
        if (hookSignals.length > 200) {
          hookSignals.splice(0, hookSignals.length - 200);
        }
        api.logger.info(`claw-guard hook ${signal.hook} ${signal.status} ${signal.detail}`);
      },
    });

    void writeHookDecisionAudit({
      kind: "observed",
      detail: "plugin_loaded",
      reasons: [],
    }).catch((err) => {
      api.logger.warn(`claw-guard hook audit write failed: ${String(err)}`);
    });

    api.logger.info("claw-guard loaded");

    void writeAudit({ kind: "command", command: "plugin_loaded" }).catch((err) => {
      api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
    });
  },
};

export default clawGuardPlugin;
