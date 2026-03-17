import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Alerte Claw Guard" : "Avertissement Claw Guard";
  const action =
    message.action === "block"
      ? "Cette action a ete bloquee pour des raisons de securite."
      : "Cette action semble risquee. Verifiez-la avant de continuer.";
  const reasons = message.reasons.length > 0 ? message.reasons.join(", ") : "non precise";
  return [
    title,
    "",
    `Outil: ${message.toolName}`,
    `Requete: ${message.instruction}`,
    `Raisons: ${reasons}`,
    "",
    action,
  ].join("\n");
}

export const frFRCatalog: GuardNoticeCatalog = {
  locale: "fr-FR",
  formatGuardNotice: format,
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `Langue actuelle : ${message.currentLocale ?? "auto"}`,
        `Langues prises en charge : ${message.supportedLocales.join(", ")}`,
        "Utilisation :",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `Langue invalide : ${message.requestedLocale ?? ""}`,
        `Langues prises en charge : ${message.supportedLocales.join(", ")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "Langue des alertes : automatique",
        `Langue enregistrée : ${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `Langue des alertes : ${message.requestedLocale ?? message.savedLocale ?? "fr-FR"}`,
      `Langue enregistrée : ${message.savedLocale ?? message.requestedLocale ?? "fr-FR"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    return message.mode === "confirm"
      ? [
          "Action dangereuse : ceci met a niveau OpenClaw et redemarre la passerelle. La session en cours peut etre coupee en quelques secondes.",
          `Version cible : ${message.target ?? "latest"}`,
          "Pour continuer, executez ceci dans les 60 secondes :",
          `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Parametres de confirmation invalides. Lancez d abord /sec_openclaw_upgrade pour obtenir un code."
        : message.mode === "expired"
          ? "Le code de confirmation a expire. Relancez /sec_openclaw_upgrade."
          : message.mode === "invalid_token"
            ? "Code de confirmation invalide. Utilisez celui renvoye par le dernier /sec_openclaw_upgrade."
            : message.mode === "launch_started"
              ? [
                  "La mise a niveau a demarre en arriere-plan. La passerelle redemarrera dans quelques secondes et la session en cours peut etre coupee.",
                  `Version cible : ${message.target ?? "latest"}`,
                  `config_backup: ${message.backupPath ?? "unavailable"}`,
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/sec_openclaw_upgrade est pris en charge uniquement sur Windows, macOS et Linux."
                : message.mode === "launch_in_progress"
                  ? "Une tache de mise a niveau demarre deja. Reessayez dans un instant."
                  : `Echec du demarrage de la mise a niveau : ${message.error ?? "erreur inconnue"}`;
  },
};
