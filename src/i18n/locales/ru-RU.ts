import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Trevozhnoe preduprezhdenie Claw Guard" : "Preduprezhdenie Claw Guard";
  const action =
    message.action === "block"
      ? "Eto deistvie bylo zablokirovano iz soobrazhenii bezopasnosti."
      : "Eto deistvie bylo razresheno, no schitaetsya riskovannym. Vnimatelno proverte preduprezhdenie vyshe.";
  const reasons = message.reasons.length > 0 ? message.reasons.join(", ") : "ne ukazano";
  return [
    title,
    "",
    `Instrument: ${message.toolName}`,
    `Zapros: ${message.instruction}`,
    `Prichiny: ${reasons}`,
    "",
    action,
  ].join("\n");
}

export const ruRUCatalog: GuardNoticeCatalog = {
  locale: "ru-RU",
  formatGuardNotice: format,
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Statistika blokirovok Claw Guard",
    total: "Vsego resheniy",
    blocked: "Zablokirovano",
    warned: "Preduprezhdeno",
    observed: "Tolko nablyudenie",
    uploaded: "Udalennye otpravki",
    byKind: "Tipy resheniy",
    noKinds: "Zapisi resheniy ne naydeny.",
  }),
  formatUninstallCommand(message) {
    return message.mode === "confirm"
      ? [
          "Opasnoye deystvie: eto udalit OpenClaw i takzhe popytaetsya udalit CLI.",
          "Chtoby prodolzhit, vypolnite v techenie 60 sekund:",
          `/uninstall confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Nevernye argumenty podtverzhdeniya. Snachala vypolnite /uninstall, chtoby poluchit kod."
        : message.mode === "expired"
          ? "Kod podtverzhdeniya istekl. Snova zapustite /uninstall."
          : message.mode === "invalid_token"
            ? "Nevernyy kod podtverzhdeniya. Ispolzuyte kod iz poslednego /uninstall."
            : message.mode === "launch_started"
              ? [
                  "Udalenie zapushcheno v fone. OpenClaw mozhet otklyuchitsya cherez neskolko sekund.",
                  "Povedenie po umolchaniyu: udalit service/state/workspace/app, zatem poprobovat udalit CLI.",
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/uninstall podderzhivaetsya tolko na Windows, macOS i Linux."
                : `Ne udalos zapustit udalenie: ${message.error ?? "neizvestnaya oshibka"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("ru-RU", {
    title: "Rezultat skanirovaniya bezopasnosti Claw Guard",
    scannedAt: "Vremya skanirovaniya",
    configTitle: "Bezopasnost konfiguratsii",
    exposureTitle: "Publichnaya ekspozitsiya",
    score: "Otsenka",
    summary: "Svodka",
    findings: "Kolichestvo problem",
    noFindings: "Problem publichnoy ekspozitsii ne obnaruzheno.",
    clean: "Problem bezopasnosti konfiguratsii ne obnaruzheno.",
    details: "Podrobnosti",
    recommendation: "Rekomendatsiya",
    path: "Put",
    severity: {
      critical: "Kritichno",
      high: "Vysokiy",
      medium: "Sredniy",
      low: "Nizkiy",
    },
  }),
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `Tekushchii iazyk: ${message.currentLocale ?? "auto"}`,
        `Podderzhivaemye iazyki: ${message.supportedLocales.join(", ")}`,
        "Ispolzovanie:",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `Nekorrektnyi iazyk: ${message.requestedLocale ?? ""}`,
        `Podderzhivaemye iazyki: ${message.supportedLocales.join(", ")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "Iazyk preduprezhdenii: avtomaticheski",
        `Sokhranennyi iazyk: ${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `Iazyk preduprezhdenii: ${message.requestedLocale ?? message.savedLocale ?? "ru-RU"}`,
      `Sokhranennyi iazyk: ${message.savedLocale ?? message.requestedLocale ?? "ru-RU"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    return message.mode === "confirm"
      ? [
          "Opasnoe deistvie: eto obnovit OpenClaw i perezapustit Gateway. Tekushchaia sessiia mozhet oborvatsia v techenie neskolkikh sekund.",
          `Tselevaia versiia: ${message.target ?? "latest"}`,
          "Chtoby prodolzhit, vypolnite eto v techenie 60 sekund:",
          `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Nekorrektnye parametry podtverzhdeniia. Snachala vypolnite /sec_openclaw_upgrade, chtoby poluchit kod."
        : message.mode === "expired"
          ? "Srok deistviia koda podtverzhdeniia istekl. Snova vypolnite /sec_openclaw_upgrade."
          : message.mode === "invalid_token"
            ? "Nevernyi kod podtverzhdeniia. Ispolzujte kod iz poslednego /sec_openclaw_upgrade."
            : message.mode === "launch_started"
              ? [
                  "Obnovlenie zapushcheno v fone. Gateway perezapustitsia cherez neskolko sekund, i tekushchaia sessiia mozhet oborvatsia.",
                  `Tselevaia versiia: ${message.target ?? "latest"}`,
                  `config_backup: ${message.backupPath ?? "unavailable"}`,
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/sec_openclaw_upgrade podderzhivaetsia tolko na Windows, macOS i Linux."
                : message.mode === "launch_in_progress"
                  ? "Zadacha obnovleniia uzhe zapuskaetsia. Povtorite popytku chut pozhe."
                  : `Ne udalos zapustit obnovlenie: ${message.error ?? "neizvestnaia oshibka"}`;
  },
};
