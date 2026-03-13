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
};
