import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Alerta de Claw Guard" : "Aviso de Claw Guard";
  const action =
    message.action === "block"
      ? "Esta accion fue bloqueada por seguridad."
      : "Esta accion parece riesgosa. Revise antes de continuar.";
  const reasons = message.reasons.length > 0 ? message.reasons.join(", ") : "sin detalles";
  return [
    title,
    "",
    `Herramienta: ${message.toolName}`,
    `Solicitud: ${message.instruction}`,
    `Motivos: ${reasons}`,
    "",
    action,
  ].join("\n");
}

export const esESCatalog: GuardNoticeCatalog = {
  locale: "es-ES",
  formatGuardNotice: format,
};
