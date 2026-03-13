import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Trevozhnoe preduprezhdenie Claw Guard" : "Preduprezhdenie Claw Guard";
  const action =
    message.action === "block"
      ? "Eto deistvie bylo zablokirovano iz soobrazhenii bezopasnosti."
      : "Eto deistvie schitaetsya riskovannym. Proverte ego pered prodolzheniem.";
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
};
