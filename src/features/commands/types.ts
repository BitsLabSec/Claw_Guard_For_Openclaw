import type { OpenClawPluginApi } from "../../openclaw.js";
import type { OpenClawUpgradeLaunchResult } from "../../commands/upgrade.js";
import type { ClawGuardConfig } from "../../config/types.js";
import type { SupportedLocale } from "../../i18n/types.js";
import type { GuardModelAdapter } from "../../runtime/model-adapter.js";
import type { OpenClawFileAccess } from "../../runtime/openclaw-files.js";

export type CommandOperations = {
  runUpgradeLaunch: (target: string, locale: SupportedLocale) => Promise<OpenClawUpgradeLaunchResult>;
  getNotificationLocale: () => Promise<string | undefined>;
  setNotificationLocale: (locale: string | undefined) => Promise<{ locale: string | null }>;
  runPause: () => Promise<unknown>;
  runResume: () => Promise<unknown>;
  readPauseStatus: () => Promise<unknown>;
  readAuditTail: (size: number) => Promise<{ count: number; entries: Array<Record<string, unknown>> }>;
  readBlockStats: (size: number) => Promise<Record<string, unknown>>;
  runSecurityScan: () => Promise<unknown>;
  runExposureScan: () => Promise<unknown>;
  runConfigScan: () => Promise<unknown>;
};

export type CreateCommandDefinitionsDeps = {
  api: OpenClawPluginApi;
  cfg: ClawGuardConfig;
  fileAccess: OpenClawFileAccess;
  modelAdapter: GuardModelAdapter;
  operations: CommandOperations;
};
