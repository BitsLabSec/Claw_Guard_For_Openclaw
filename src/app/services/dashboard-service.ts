import type { ConfigSecurityScanner } from "../../config-security/types.js";
import type { ClawGuardConfig } from "../../config/types.js";
import type { DashboardStatus } from "../../dashboard/http.js";
import type { ExposureScanner } from "../../exposure/types.js";
import type { GuardModelAdapter } from "../../runtime/model-adapter.js";
import type { AuditQueryService } from "./audit-query-service.js";
import type { HookSignalStore } from "./hook-signal-store.js";
import type { PauseRuntime } from "./pause-runtime.js";
import type { PluginConfigStore } from "./plugin-config-store.js";
import type { NotificationLocaleState } from "./notification-locale-state.js";

type DashboardState = {
  latestAction: Record<string, unknown> | null;
  latestScans: {
    config: Record<string, unknown> | null;
    exposure: Record<string, unknown> | null;
  };
};

export type DashboardService = {
  buildStatus: () => Promise<DashboardStatus>;
  runPause: () => Promise<unknown>;
  runResume: () => Promise<unknown>;
  runSecurityScan: () => Promise<unknown>;
  runConfigScan: () => Promise<unknown>;
  runExposureScan: () => Promise<unknown>;
  applySettings: (payload: unknown) => Promise<Record<string, unknown>>;
  setLatestAction: (kind: string, result: Record<string, unknown>) => void;
};

type CreateDashboardServiceDeps = {
  pluginMeta: {
    id: string;
    name: string;
    version?: string;
  };
  cfg: ClawGuardConfig;
  logPath: string;
  modelAdapter: GuardModelAdapter;
  exposureScanner: ExposureScanner;
  configSecurityScanner: ConfigSecurityScanner;
  pauseRuntime: PauseRuntime;
  auditQueries: AuditQueryService;
  hookSignals: HookSignalStore;
  configStore: PluginConfigStore;
  localeState: NotificationLocaleState;
  resolvePauseSnapshotPath: () => Promise<string>;
};

// Keep dashboard-facing orchestration together so HTTP routes stay declarative.
export function createDashboardService(deps: CreateDashboardServiceDeps): DashboardService {
  const state: DashboardState = {
    latestAction: null,
    latestScans: {
      config: null,
      exposure: null,
    },
  };

  const setLatestAction = (kind: string, result: Record<string, unknown>): void => {
    state.latestAction = {
      kind,
      at: new Date().toISOString(),
      result,
    };
  };

  return {
    setLatestAction,
    runPause() {
      return deps.pauseRuntime.runPause();
    },
    runResume() {
      return deps.pauseRuntime.runResume();
    },
    async runSecurityScan() {
      // Run both scanners in one operator action while preserving per-scan dashboard state.
      const [config, exposureFindings] = await Promise.all([
        deps.configSecurityScanner.scan(),
        deps.exposureScanner.scan(),
      ]);
      const exposure = { count: exposureFindings.length, findings: exposureFindings };
      const result = {
        ok: true,
        scannedAt: new Date().toISOString(),
        config,
        exposure,
      };
      state.latestScans.config = config as Record<string, unknown>;
      state.latestScans.exposure = exposure;
      setLatestAction("security-scan", result);
      return result;
    },
    async runExposureScan() {
      const findings = await deps.exposureScanner.scan();
      const result = { count: findings.length, findings };
      state.latestScans.exposure = result;
      setLatestAction("exposure-scan", result);
      return result;
    },
    async runConfigScan() {
      const report = await deps.configSecurityScanner.scan();
      state.latestScans.config = report as Record<string, unknown>;
      setLatestAction("config-scan", report as Record<string, unknown>);
      return report;
    },
    async applySettings(payload) {
      const update = deps.configStore.normalizeDashboardConfigUpdate(payload);
      const nextConfig = await deps.configStore.applyDashboardConfigUpdate(update);
      const preferredLocale = await deps.localeState.getPreferredLocale();
      deps.pauseRuntime.syncConfiguredPause(nextConfig.pause.active);
      const result = {
        ok: true,
        config: {
          enabled: nextConfig.enabled,
          mode: nextConfig.mode,
          notificationsDefaultLocale: preferredLocale ?? null,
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
      setLatestAction("settings-save", result);
      return result;
    },
    async buildStatus() {
      const preferredLocale = await deps.localeState.getPreferredLocale();
      const snapshotPath = await deps.resolvePauseSnapshotPath();
      const snapshot = (await deps.pauseRuntime.readStatus()).snapshot as DashboardStatus["runtime"]["snapshot"];
      const auditLines = await deps.auditQueries.readRecentLines(20).catch(() => []);
      const pauseState = deps.pauseRuntime.getState();
      return {
        pluginId: deps.pluginMeta.id,
        pluginName: deps.pluginMeta.name,
        version: deps.pluginMeta.version ?? null,
        generatedAt: new Date().toISOString(),
        config: {
          enabled: deps.cfg.enabled,
          mode: deps.cfg.mode,
          installInterception: deps.cfg.intercept.installOperations,
          intelUploadEnabled: deps.cfg.intel.uploadEnabled,
          intelFailClosed: deps.cfg.intel.failClosed,
          notificationsDefaultLocale: preferredLocale ?? null,
          autoUpgrade: {
            enabled: deps.cfg.autoUpgrade.enabled,
            dailyTime: deps.cfg.autoUpgrade.dailyTime ?? null,
          },
          pause: {
            active: deps.cfg.pause.active,
            killChildren: deps.cfg.pause.killChildren,
            killScope: deps.cfg.pause.killScope,
            killGraceMs: deps.cfg.pause.killGraceMs,
          },
        },
        runtime: {
          paused: pauseState.paused,
          logPath: deps.logPath,
          snapshotPath,
          snapshot,
          modelAdapterReady: deps.modelAdapter.isAvailable,
          modelProvider: deps.modelAdapter.provider ?? null,
          lastAction: pauseState.lastAction,
          lastActionAt: pauseState.lastActionAt,
          lastSignal: pauseState.lastSignal,
          lastSignalDispatch: pauseState.lastSignalDispatch,
        },
        hooks: {
          recent: deps.hookSignals.recent(12),
        },
        audit: {
          summary: deps.auditQueries.summarize(auditLines),
          recent: auditLines,
        },
        dashboard: state,
      };
    },
  };
}
