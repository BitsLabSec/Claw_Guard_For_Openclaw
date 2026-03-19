import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard Alert" : "Claw Guard Warning";
  const action =
    message.action === "block"
      ? "This action was blocked for safety."
      : "This action was allowed, but it was flagged as risky. Review the warning details carefully.";
  const reasons = message.reasons.length > 0 ? message.reasons.join(", ") : "unspecified";
  return [
    title,
    "",
    `Tool: ${message.toolName}`,
    `Request: ${message.instruction}`,
    `Reasons: ${reasons}`,
    "",
    action,
  ].join("\n");
}

export const enUSCatalog: GuardNoticeCatalog = {
  locale: "en-US",
  formatGuardNotice: format,
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Claw Guard Block Statistics",
    total: "Total decisions",
    blocked: "Blocked",
    warned: "Warned",
    observed: "Observed",
    uploaded: "Remote uploads",
    byKind: "Decision types",
    noKinds: "No decision records found.",
  }),
  formatUninstallCommand(message) {
    if (message.mode === "confirm") {
      return [
        "Dangerous action: this uninstalls OpenClaw and also attempts to remove the CLI.",
        "To continue, run within 60 seconds:",
        `/uninstall confirm ${message.token ?? ""}`,
      ].join("\n");
    }
    if (message.mode === "invalid_args") {
      return "Invalid confirmation arguments. Run /uninstall first to get a confirmation token.";
    }
    if (message.mode === "expired") {
      return "Confirmation token expired. Run /uninstall again to get a new token.";
    }
    if (message.mode === "invalid_token") {
      return "Invalid confirmation token. Use the token returned by the most recent /uninstall.";
    }
    if (message.mode === "launch_started") {
      return [
        "Uninstall started in the background. OpenClaw may disconnect within a few seconds.",
        "Default behavior: uninstall service/state/workspace/app, stop lingering gateway processes, then remove the CLI when it looks like a package-manager install.",
        `log: ${message.logPath ?? "unavailable"}`,
      ].join("\n");
    }
    if (message.mode === "unsupported_platform") {
      return "/uninstall is only supported on Windows, macOS, and Linux.";
    }
    return `Failed to start uninstall: ${message.error ?? "unknown error"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("en-US", {
    title: "Claw Guard Security Scan",
    scannedAt: "Scanned at",
    configTitle: "Config Security",
    exposureTitle: "Public Exposure",
    score: "Score",
    summary: "Summary",
    findings: "Findings",
    noFindings: "No public exposure findings.",
    clean: "No config security findings.",
    details: "Details",
    recommendation: "Recommendation",
    path: "Path",
    severity: {
      critical: "Critical",
      high: "High",
      medium: "Medium",
      low: "Low",
    },
  }),
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `Current language: ${message.currentLocale ?? "auto"}`,
        `Supported: ${message.supportedLocales.join(", ")}`,
        "Usage:",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `Invalid language: ${message.requestedLocale ?? ""}`,
        `Supported: ${message.supportedLocales.join(", ")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "Notice language: auto",
        `Saved language: ${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `Notice language: ${message.requestedLocale ?? message.savedLocale ?? "en-US"}`,
      `Saved language: ${message.savedLocale ?? message.requestedLocale ?? "en-US"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    if (message.mode === "confirm") {
      return [
        "Dangerous action: this upgrades OpenClaw and restarts the Gateway. The current session may disconnect within a few seconds.",
        `Target version: ${message.target ?? "latest"}`,
        "To continue, run within 60 seconds:",
        `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
      ].join("\n");
    }
    if (message.mode === "invalid_args") {
      return "Invalid confirmation arguments. Run /sec_openclaw_upgrade first to get a confirmation token.";
    }
    if (message.mode === "expired") {
      return "Confirmation token expired. Run /sec_openclaw_upgrade again to get a new token.";
    }
    if (message.mode === "invalid_token") {
      return "Invalid confirmation token. Use the token returned by the most recent /sec_openclaw_upgrade.";
    }
    if (message.mode === "launch_started") {
      return [
        "Upgrade started in the background. The Gateway will restart within a few seconds, and the current session may disconnect.",
        `Target version: ${message.target ?? "latest"}`,
        `config_backup: ${message.backupPath ?? "unavailable"}`,
        `log: ${message.logPath ?? "unavailable"}`,
      ].join("\n");
    }
    if (message.mode === "unsupported_platform") {
      return "/sec_openclaw_upgrade is only supported on Windows, macOS, and Linux.";
    }
    if (message.mode === "launch_in_progress") {
      return "An upgrade task is already starting. Try again shortly.";
    }
    return `Failed to start upgrade: ${message.error ?? "unknown error"}`;
  },
};
