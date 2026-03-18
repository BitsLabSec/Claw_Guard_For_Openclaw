import { createFileAuditWriter } from "../audit/file-writer.js";
import { createAuditQueryService } from "./services/audit-query-service.js";
import { createDashboardService } from "./services/dashboard-service.js";
import { createHookSignalStore } from "./services/hook-signal-store.js";
import { createMutableConfigState } from "./services/mutable-config-state.js";
import { createNotificationLocaleState } from "./services/notification-locale-state.js";
import { createPauseRuntime } from "./services/pause-runtime.js";
import { createPluginConfigStore } from "./services/plugin-config-store.js";
import { createPluginStatePaths } from "./services/plugin-state.js";
import { launchOpenClawUpgrade } from "../commands/upgrade.js";
import { createAutoUpgradeController } from "../commands/auto-upgrade.js";
import { createConfigSecurityScanner } from "../config-security/scanner.js";
import { resolveClawGuardConfig } from "../config/resolve.js";
import { createBasicExposureScanner } from "../exposure/basic-scanner.js";
import { createClawGuardFeatures } from "../features/registry.js";
import { installHooks } from "../features/hooks/index.js";
import { registerFeatureContributions } from "../features/types.js";
import { evaluateEvent } from "../guard/engine.js";
import type { GuardEvent } from "../guard/types.js";
import { createHttpIntelClient } from "../intel/http-client.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "../intel/types.js";
import type { OpenClawPluginApi, OpenClawPluginDefinition } from "../openclaw.js";
import { createGuardModelAdapter } from "../runtime/model-adapter.js";
import { createOpenClawFileAccess } from "../runtime/openclaw-files.js";
import type { HookDecisionRecord } from "../hooks/decision-log.js";
import type { CommandOperations } from "../features/commands/types.js";
import { formatUpgradeCommand, resolveSupportedLocale } from "../i18n/index.js";
import type { SupportedLocale } from "../i18n/types.js";

// Keep bootstrap as the single composition root while business workflows live in dedicated services.
const clawGuardPlugin: OpenClawPluginDefinition = {
  id: "claw-guard",
  name: "Claw Guard",
  register(api) {
    const cfg = resolveClawGuardConfig(api.pluginConfig);
    const modelAdapter = createGuardModelAdapter(api, cfg);
    const fileAccess = createOpenClawFileAccess(api, cfg);
    const statePaths = createPluginStatePaths(api, cfg);
    const mutableConfigState = createMutableConfigState({
      cfg,
      resolveStatePath: statePaths.resolveMutableConfigStatePath,
    });
    const localeState = createNotificationLocaleState({
      initialLocale: cfg.notifications.defaultLocale,
      resolveStatePath: statePaths.resolveNotificationLocaleStatePath,
      onChange(locale) {
        cfg.notifications.defaultLocale = locale;
      },
      logger: api.logger,
    });
    const configStore = createPluginConfigStore(cfg, localeState, mutableConfigState);
    const exposureScanner = createBasicExposureScanner(fileAccess.loadConfig);
    const configSecurityScanner = createConfigSecurityScanner({
      loadConfig: fileAccess.loadConfig,
      resolveConfigPath: async () => (await statePaths.resolveOpenClawConfigPath()) ?? null,
    });
    const logPath = cfg.log.path?.trim() ? cfg.log.path : statePaths.defaultLogPath();
    const audit = createFileAuditWriter(logPath);
    const auditQueries = createAuditQueryService(logPath);
    const hookSignals = createHookSignalStore();
    const intelClient = createHttpIntelClient({ config: cfg, logger: api.logger });
    let upgradeLaunchInProgress = false;

    const writeLocalVerdictEntry = async (event: GuardEvent) => {
      const verdict = evaluateEvent(cfg, event);
      await audit.write({ type: "local_verdict", ts: new Date().toISOString(), event, verdict });
    };

    const writeRemoteEvaluationEntry = async (
      request: SecurityPolicyRequest,
      response: SecurityPolicyResponse | null,
    ) => {
      await audit.write({
        type: "remote_evaluation",
        ts: new Date().toISOString(),
        securityRequest: request,
        securityResponse: response,
      });
    };

    const writeHookDecisionEntry = async (decision: HookDecisionRecord) => {
      await audit.write({
        type: "hook_decision",
        ts: new Date().toISOString(),
        hookDecision: decision,
      });
    };

    const runUpgradeLaunch = async (target: string, locale: SupportedLocale) => {
      if (upgradeLaunchInProgress) {
        return {
          ok: false,
          target,
          message: formatUpgradeCommand(locale, { mode: "launch_in_progress" }),
        };
      }
      upgradeLaunchInProgress = true;
      try {
        return await launchOpenClawUpgrade({
          logger: api.logger,
          configPath: await statePaths.resolveOpenClawConfigPath(),
          target,
          locale,
        });
      } finally {
        upgradeLaunchInProgress = false;
      }
    };

    let reportDashboardAction = (_kind: string, _result: Record<string, unknown>): void => {};

    const pauseRuntime = createPauseRuntime({
      api,
      cfg,
      fileAccess,
      resolvePauseSnapshotPath: statePaths.resolvePauseSnapshotPath,
      readConfigPauseActive: configStore.readConfigPauseActive,
      writeAudit: writeLocalVerdictEntry,
      onDashboardAction(kind, result) {
        reportDashboardAction(kind, result);
      },
    });

    const dashboardService = createDashboardService({
      pluginMeta: {
        id: clawGuardPlugin.id,
        name: clawGuardPlugin.name ?? clawGuardPlugin.id,
        version: clawGuardPlugin.version,
      },
      cfg,
      logPath,
      modelAdapter,
      exposureScanner,
      configSecurityScanner,
      pauseRuntime,
      auditQueries,
      hookSignals,
      configStore,
      localeState,
      resolvePauseSnapshotPath: statePaths.resolvePauseSnapshotPath,
    });
    reportDashboardAction = dashboardService.setLatestAction;

    const autoUpgradeController = createAutoUpgradeController({
      logger: api.logger,
      getConfig: () => cfg.autoUpgrade,
      setConfig: async (nextAutoUpgrade) => {
        await configStore.writeAutoUpgradeConfig(nextAutoUpgrade);
        cfg.autoUpgrade.enabled = nextAutoUpgrade.enabled;
        cfg.autoUpgrade.dailyTime = nextAutoUpgrade.dailyTime;
      },
      resolveStatePath: statePaths.resolveAutoUpgradeStatePath,
      isPaused: pauseRuntime.isPaused,
      launchUpgrade: (target) =>
        runUpgradeLaunch(
          target,
          resolveSupportedLocale({
            preferredLocale: cfg.notifications.defaultLocale,
            envLocale: process.env.LANG,
          }),
        ),
    });

    api.registerService?.(autoUpgradeController.service);

    const operations: CommandOperations = {
      runUpgradeLaunch,
      setNotificationLocale: (locale) => configStore.writeNotificationLocale(locale),
      getNotificationLocale: () => localeState.getPreferredLocale(),
      runPause: () => pauseRuntime.runPause(),
      runResume: () => pauseRuntime.runResume(),
      readPauseStatus: () => pauseRuntime.readStatus(),
      readAuditTail: (size) => auditQueries.readTail(size),
      readBlockStats: (size) => auditQueries.readBlockStats(size),
      runSecurityScan: () => dashboardService.runSecurityScan(),
      runExposureScan: () => dashboardService.runExposureScan(),
      runConfigScan: () => dashboardService.runConfigScan(),
    };

    registerFeatureContributions(
      api,
      createClawGuardFeatures({
        commands: {
          api,
          cfg,
          fileAccess,
          modelAdapter,
          operations,
        },
        dashboard: {
          cfg,
          service: dashboardService,
          getNotificationLocale: () => localeState.getPreferredLocale(),
        },
      }),
    );

    installHooks(api, cfg, {
      isPaused: pauseRuntime.isPaused,
      pluginId: api.id,
      evaluateRemote: (payload) => intelClient.evaluate(payload),
      checkSkillHash: (payload) => intelClient.checkSkillHash(payload),
      uploadSkillReportHash: (payload) => intelClient.uploadSkillReportHash(payload),
      uploadSkillReportFile: (payload) => intelClient.uploadSkillReportFile(payload),
      resolveSkillReportDir: () => statePaths.resolveSkillReportDir(),
      recordEvent: (payload, response) => writeRemoteEvaluationEntry(payload, response),
      recordDecision: (decision) => writeHookDecisionEntry(decision),
      onSignal(signal) {
        const event = hookSignals.record(signal);
        api.logger.info(`claw-guard hook ${event.hook} ${event.status} ${event.detail}`);
      },
      getNotificationLocale: () => localeState.getPreferredLocale(),
    });

    void writeHookDecisionEntry({
      kind: "observed",
      detail: "plugin_loaded",
      reasons: [],
    }).catch((err) => {
      api.logger.warn(`claw-guard hook audit write failed: ${String(err)}`);
    });

    api.logger.info("claw-guard loaded");

    void writeLocalVerdictEntry({ kind: "command", command: "plugin_loaded" }).catch((err) => {
      api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
    });
  },
};

export default clawGuardPlugin;
