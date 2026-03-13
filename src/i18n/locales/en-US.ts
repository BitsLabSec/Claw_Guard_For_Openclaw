import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard Alert" : "Claw Guard Warning";
  const action =
    message.action === "block"
      ? "This action was blocked for safety."
      : "This action was flagged as risky. Please review it carefully.";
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
};
