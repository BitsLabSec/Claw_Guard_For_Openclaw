import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Alerte Claw Guard" : "Avertissement Claw Guard";
  const action =
    message.action === "block"
      ? "Cette action a ete bloquee pour des raisons de securite."
      : "Cette action a ete autorisee, mais elle semble risquee. Verifiez attentivement les details de l'avertissement.";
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
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Statistiques de blocage Claw Guard",
    total: "Decisions totales",
    blocked: "Bloque",
    warned: "Averti",
    observed: "Observe",
    uploaded: "Envois distants",
    byKind: "Types de decision",
    noKinds: "Aucun enregistrement de decision.",
  }),
  formatUninstallCommand(message) {
    return message.mode === "confirm"
      ? [
          "Action dangereuse : cela desinstalle OpenClaw et tente aussi de supprimer le CLI.",
          "Pour continuer, executez dans les 60 secondes :",
          `/uninstall confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Arguments de confirmation invalides. Executez d'abord /uninstall pour obtenir un code."
        : message.mode === "expired"
          ? "Le code de confirmation a expire. Relancez /uninstall pour en obtenir un nouveau."
          : message.mode === "invalid_token"
            ? "Code de confirmation invalide. Utilisez le code retourne par le dernier /uninstall."
            : message.mode === "launch_started"
              ? [
                  "La desinstallation a demarre en arriere-plan. OpenClaw peut se deconnecter dans quelques secondes.",
                  "Comportement par defaut : desinstaller service/state/workspace/app puis tenter de supprimer le CLI.",
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/uninstall est uniquement pris en charge sur Windows, macOS et Linux."
                : `Echec du lancement de la desinstallation : ${message.error ?? "erreur inconnue"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("fr-FR", {
    title: "Resultat de scan de securite Claw Guard",
    scannedAt: "Analyse effectuee le",
    configTitle: "Securite de la configuration",
    exposureTitle: "Exposition publique",
    score: "Score",
    summary: "Resume",
    findings: "Nombre de problemes",
    noFindings: "Aucun probleme d'exposition publique detecte.",
    clean: "Aucun probleme de securite de configuration detecte.",
    details: "Details",
    recommendation: "Recommandation",
    path: "Chemin",
    severity: {
      critical: "Critique",
      high: "Eleve",
      medium: "Moyen",
      low: "Faible",
    },
  }),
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
