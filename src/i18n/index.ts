import type { BlockStatsCommandResult } from "./block-stats.js";
import type { OpenClawUninstallLaunchResult, UninstallAuthorizationResult } from "../commands/uninstall.js";
import { deDECatalog } from "./locales/de-DE.js";
import { enUSCatalog } from "./locales/en-US.js";
import { esESCatalog } from "./locales/es-ES.js";
import { frFRCatalog } from "./locales/fr-FR.js";
import { jaJPCatalog } from "./locales/ja-JP.js";
import { koKRCatalog } from "./locales/ko-KR.js";
import { ruRUCatalog } from "./locales/ru-RU.js";
import { zhCNCatalog } from "./locales/zh-CN.js";
import {
  formatLocalizedBlockReason,
  formatLocalizedGuardReasons,
  formatPausedBlockReason,
  formatRemoteFailureBlockReason,
} from "./reasons.js";
import type { SecurityScanCommandResult } from "./security-scan.js";
import { SUPPORTED_LOCALES, type GuardNoticeCatalog, type GuardNoticeMessage, type SupportedLocale } from "./types.js";

const catalogs: Record<SupportedLocale, GuardNoticeCatalog> = {
  "de-DE": deDECatalog,
  "en-US": enUSCatalog,
  "es-ES": esESCatalog,
  "fr-FR": frFRCatalog,
  "ja-JP": jaJPCatalog,
  "ko-KR": koKRCatalog,
  "ru-RU": ruRUCatalog,
  "zh-CN": zhCNCatalog,
};

const languageFallbacks: Record<string, SupportedLocale> = {
  de: "de-DE",
  en: "en-US",
  es: "es-ES",
  fr: "fr-FR",
  ja: "ja-JP",
  ko: "ko-KR",
  ru: "ru-RU",
  zh: "zh-CN",
};

const phonePrefixLocales: Array<[string, SupportedLocale]> = [
  ["+86", "zh-CN"],
  ["+81", "ja-JP"],
  ["+82", "ko-KR"],
  ["+33", "fr-FR"],
  ["+49", "de-DE"],
  ["+34", "es-ES"],
  ["+7", "ru-RU"],
  ["+1", "en-US"],
  ["+44", "en-US"],
];

export function isSupportedLocale(value: string): value is SupportedLocale {
  return value in catalogs;
}

export function normalizeLocaleValue(value: string | undefined): SupportedLocale | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  if (isSupportedLocale(trimmed)) {
    return trimmed;
  }
  const [language] = trimmed.split(/[-_]/, 1);
  return language ? languageFallbacks[language.toLowerCase()] : undefined;
}

function inferLocaleFromRecipient(recipient: string | undefined): SupportedLocale | undefined {
  const trimmed = recipient?.trim();
  if (!trimmed) {
    return undefined;
  }
  for (const [prefix, locale] of phonePrefixLocales) {
    if (trimmed.startsWith(prefix)) {
      return locale;
    }
  }
  return undefined;
}

function inferLocaleFromAcceptLanguage(value: string | undefined): SupportedLocale | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }

  for (const candidate of trimmed.split(",")) {
    const tag = candidate.split(";", 1)[0]?.trim();
    const normalized = normalizeLocaleValue(tag);
    if (normalized) {
      return normalized;
    }
  }

  return undefined;
}

export function resolveSupportedLocale(params: {
  preferredLocale?: string;
  recipient?: string;
  envLocale?: string;
  acceptLanguage?: string;
}): SupportedLocale {
  return (
    normalizeLocaleValue(params.preferredLocale) ??
    inferLocaleFromAcceptLanguage(params.acceptLanguage) ??
    inferLocaleFromRecipient(params.recipient) ??
    normalizeLocaleValue(params.envLocale) ??
    "en-US"
  );
}

export function resolveNoticeLocale(params: {
  preferredLocale?: string;
  recipient?: string;
  envLocale?: string;
}): SupportedLocale {
  return resolveSupportedLocale(params);
}

export function formatGuardNotice(
  locale: SupportedLocale,
  message: GuardNoticeMessage,
): string {
  return catalogs[locale].formatGuardNotice({
    ...message,
    reasons: formatLocalizedGuardReasons(locale, message.reasons),
  });
}

export function formatGuardBlockReason(locale: SupportedLocale, reasons: string[]): string {
  return formatLocalizedBlockReason(locale, reasons);
}

export function formatPausedGuardBlock(locale: SupportedLocale): string {
  return formatPausedBlockReason(locale);
}

export function formatRemoteFailureGuardBlock(locale: SupportedLocale): string {
  return formatRemoteFailureBlockReason(locale);
}

export function formatLanguageCommand(
  locale: SupportedLocale,
  message: {
    currentLocale?: string;
    savedLocale?: string | null;
    requestedLocale?: string;
    supportedLocales: readonly SupportedLocale[];
    mode: "help" | "updated" | "auto" | "invalid";
  },
): string {
  return catalogs[locale].formatLanguageCommand(message);
}

export function formatBlockStatsCommand(
  locale: SupportedLocale,
  message: BlockStatsCommandResult,
): string {
  return catalogs[locale].formatBlockStatsCommand(message);
}

export function formatUninstallCommand(
  locale: SupportedLocale,
  message: UninstallAuthorizationResult | OpenClawUninstallLaunchResult,
): string {
  return catalogs[locale].formatUninstallCommand(message);
}

export function formatSecurityScanCommand(
  locale: SupportedLocale,
  message: SecurityScanCommandResult,
): string {
  return catalogs[locale].formatSecurityScanCommand(message);
}

export function formatUpgradeCommand(
  locale: SupportedLocale,
  message: {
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
  },
): string {
  return catalogs[locale].formatUpgradeCommand(message);
}

export { SUPPORTED_LOCALES };
