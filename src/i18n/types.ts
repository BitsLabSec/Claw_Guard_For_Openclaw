export type SupportedLocale =
  | "en-US"
  | "zh-CN"
  | "ja-JP"
  | "ko-KR"
  | "fr-FR"
  | "de-DE"
  | "es-ES"
  | "ru-RU";

export const SUPPORTED_LOCALES: SupportedLocale[] = [
  "en-US",
  "zh-CN",
  "ja-JP",
  "ko-KR",
  "fr-FR",
  "de-DE",
  "es-ES",
  "ru-RU",
];

export type GuardNoticeSeverity = "yellow" | "red";

export type GuardNoticeMessage = {
  severity: GuardNoticeSeverity;
  action: "warn" | "block";
  toolName: string;
  instruction: string;
  reasons: string[];
};

export type GuardNoticeCatalog = {
  locale: SupportedLocale;
  formatGuardNotice: (message: GuardNoticeMessage) => string;
  formatBlockStatsCommand: (message: {
    total?: number;
    blocked?: number;
    warned?: number;
    observed?: number;
    uploaded?: number;
    byKind?: Record<string, number>;
  }) => string;
  formatUninstallCommand: (message: {
    allowed?: boolean;
    mode:
      | "allowed"
      | "confirm"
      | "invalid_args"
      | "expired"
      | "invalid_token"
      | "launch_started"
      | "unsupported_platform"
      | "launch_failed";
    token?: string;
    logPath?: string;
    error?: string;
  }) => string;
  formatSecurityScanCommand: (message: {
    ok?: boolean;
    scannedAt?: string;
    config?: {
      scannedAt?: string;
      score?: number;
      summary?: {
        critical: number;
        high: number;
        medium: number;
        low: number;
      };
      findings?: Array<{
        id: string;
        severity: "critical" | "high" | "medium" | "low";
        title: string;
        path?: string;
        details?: string;
        recommendation?: string;
      }>;
    };
    exposure?: {
      count?: number;
      findings?: Array<{
        id: string;
        severity: "high" | "medium" | "low";
        title: string;
        details?: string;
      }>;
    };
  }) => string;
  formatLanguageCommand: (message: {
    currentLocale?: string;
    savedLocale?: string | null;
    requestedLocale?: string;
    supportedLocales: readonly SupportedLocale[];
    mode: "help" | "updated" | "auto" | "invalid";
  }) => string;
  formatUpgradeCommand: (message: {
    mode:
      | "confirm"
      | "invalid_args"
      | "expired"
      | "invalid_token"
      | "launch_started"
      | "unsupported_platform"
      | "launch_failed"
      | "launch_in_progress";
    token?: string;
    target?: string;
    logPath?: string;
    backupPath?: string;
    error?: string;
  }) => string;
};
