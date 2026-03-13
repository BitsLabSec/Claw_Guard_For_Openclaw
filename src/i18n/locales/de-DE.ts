import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard Alarm" : "Claw Guard Warnung";
  const action =
    message.action === "block"
      ? "Diese Aktion wurde aus Sicherheitsgruenden blockiert."
      : "Diese Aktion wirkt riskant. Bitte pruefen Sie sie vor dem Fortfahren.";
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
};
