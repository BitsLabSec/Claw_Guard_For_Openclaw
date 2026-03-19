import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard Alarm" : "Claw Guard Warnung";
  const action =
    message.action === "block"
      ? "Diese Aktion wurde aus Sicherheitsgruenden blockiert."
      : "Diese Aktion wurde erlaubt, wirkt aber riskant. Pruefen Sie die Warnhinweise sorgfaeltig.";
  const reasons = message.reasons.length > 0 ? message.reasons.join(", ") : "nicht angegeben";
  return [
    title,
    "",
    `Tool: ${message.toolName}`,
    `Anfrage: ${message.instruction}`,
    `Gruende: ${reasons}`,
    "",
    action,
  ].join("\n");
}

export const deDECatalog: GuardNoticeCatalog = {
  locale: "de-DE",
  formatGuardNotice: format,
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Claw Guard Block-Statistik",
    total: "Gesamtentscheidungen",
    blocked: "Blockiert",
    warned: "Gewarnt",
    observed: "Nur beobachtet",
    uploaded: "Remote-Uploads",
    byKind: "Entscheidungstypen",
    noKinds: "Keine Entscheidungsprotokolle gefunden.",
  }),
  formatUninstallCommand(message) {
    return message.mode === "confirm"
      ? [
          "Gefaehrliche Aktion: Dies deinstalliert OpenClaw und versucht auch, die CLI zu entfernen.",
          "Zum Fortfahren innerhalb von 60 Sekunden ausfuehren:",
          `/uninstall confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Ungueltige Bestaetigungsparameter. Fuehren Sie zuerst /uninstall aus, um einen Code zu erhalten."
        : message.mode === "expired"
          ? "Der Bestaetigungscode ist abgelaufen. Fuehren Sie /uninstall erneut aus."
          : message.mode === "invalid_token"
            ? "Falscher Bestaetigungscode. Verwenden Sie den zuletzt von /uninstall zurueckgegebenen Code."
            : message.mode === "launch_started"
              ? [
                  "Deinstallation im Hintergrund gestartet. OpenClaw kann in wenigen Sekunden getrennt werden.",
                  "Standardverhalten: service/state/workspace/app deinstallieren und dann versuchen, die CLI zu entfernen.",
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/uninstall wird nur unter Windows, macOS und Linux unterstuetzt."
                : `Start der Deinstallation fehlgeschlagen: ${message.error ?? "unbekannter Fehler"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("de-DE", {
    title: "Claw Guard Sicherheitspruefung",
    scannedAt: "Geprueft am",
    configTitle: "Konfigurationssicherheit",
    exposureTitle: "Oeffentliche Exponierung",
    score: "Punktzahl",
    summary: "Zusammenfassung",
    findings: "Anzahl Befunde",
    noFindings: "Keine Befunde zur oeffentlichen Exponierung.",
    clean: "Keine Konfigurationsprobleme gefunden.",
    details: "Details",
    recommendation: "Empfehlung",
    path: "Pfad",
    severity: {
      critical: "Kritisch",
      high: "Hoch",
      medium: "Mittel",
      low: "Niedrig",
    },
  }),
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `Aktuelle Sprache: ${message.currentLocale ?? "auto"}`,
        `Unterstützte Sprachen: ${message.supportedLocales.join(", ")}`,
        "Verwendung:",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `Ungültige Sprache: ${message.requestedLocale ?? ""}`,
        `Unterstützte Sprachen: ${message.supportedLocales.join(", ")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "Warnsprache: automatisch",
        `Gespeicherte Sprache: ${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `Warnsprache: ${message.requestedLocale ?? message.savedLocale ?? "de-DE"}`,
      `Gespeicherte Sprache: ${message.savedLocale ?? message.requestedLocale ?? "de-DE"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    return message.mode === "confirm"
      ? [
          "Gefaehrliche Aktion: Dies aktualisiert OpenClaw und startet das Gateway neu. Die aktuelle Sitzung kann in wenigen Sekunden getrennt werden.",
          `Zielversion: ${message.target ?? "latest"}`,
          "Zum Fortfahren innerhalb von 60 Sekunden ausfuehren:",
          `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Ungueltige Bestaetigungsparameter. Fuehren Sie zuerst /sec_openclaw_upgrade aus, um einen Bestaetigungscode zu erhalten."
        : message.mode === "expired"
          ? "Der Bestaetigungscode ist abgelaufen. Fuehren Sie /sec_openclaw_upgrade erneut aus."
          : message.mode === "invalid_token"
            ? "Falscher Bestaetigungscode. Verwenden Sie den zuletzt von /sec_openclaw_upgrade zurueckgegebenen Code."
            : message.mode === "launch_started"
              ? [
                  "Upgrade im Hintergrund gestartet. Das Gateway wird in wenigen Sekunden neu gestartet, und die aktuelle Sitzung kann getrennt werden.",
                  `Zielversion: ${message.target ?? "latest"}`,
                  `config_backup: ${message.backupPath ?? "unavailable"}`,
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/sec_openclaw_upgrade wird nur unter Windows, macOS und Linux unterstuetzt."
                : message.mode === "launch_in_progress"
                  ? "Eine Upgrade-Aufgabe wird bereits gestartet. Bitte versuchen Sie es gleich erneut."
                  : `Upgrade-Start fehlgeschlagen: ${message.error ?? "unbekannter Fehler"}`;
  },
};
