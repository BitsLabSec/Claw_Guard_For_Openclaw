import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Alerta de Claw Guard" : "Aviso de Claw Guard";
  const action =
    message.action === "block"
      ? "Esta accion fue bloqueada por seguridad."
      : "Esta accion fue permitida, pero parece riesgosa. Revise con cuidado los detalles de la advertencia.";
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
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Estadisticas de bloqueo de Claw Guard",
    total: "Decisiones totales",
    blocked: "Bloqueado",
    warned: "Advertido",
    observed: "Solo observado",
    uploaded: "Cargas remotas",
    byKind: "Tipos de decision",
    noKinds: "No se encontraron registros de decision.",
  }),
  formatUninstallCommand(message) {
    return message.mode === "confirm"
      ? [
          "Accion peligrosa: esto desinstala OpenClaw y tambien intenta eliminar el CLI.",
          "Para continuar, ejecute dentro de 60 segundos:",
          `/uninstall confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Argumentos de confirmacion invalidos. Ejecute primero /uninstall para obtener un codigo."
        : message.mode === "expired"
          ? "El codigo de confirmacion ha expirado. Ejecute /uninstall de nuevo."
          : message.mode === "invalid_token"
            ? "Codigo de confirmacion invalido. Use el codigo devuelto por el ultimo /uninstall."
            : message.mode === "launch_started"
              ? [
                  "La desinstalacion se inicio en segundo plano. OpenClaw puede desconectarse en unos segundos.",
                  "Comportamiento predeterminado: desinstalar service/state/workspace/app y luego intentar quitar el CLI.",
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/uninstall solo es compatible con Windows, macOS y Linux."
                : `No se pudo iniciar la desinstalacion: ${message.error ?? "error desconocido"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("es-ES", {
    title: "Resultado del escaneo de seguridad de Claw Guard",
    scannedAt: "Escaneado en",
    configTitle: "Seguridad de configuracion",
    exposureTitle: "Exposicion publica",
    score: "Puntuacion",
    summary: "Resumen",
    findings: "Cantidad de hallazgos",
    noFindings: "No se detectaron problemas de exposicion publica.",
    clean: "No se detectaron problemas de seguridad en la configuracion.",
    details: "Detalles",
    recommendation: "Recomendacion",
    path: "Ruta",
    severity: {
      critical: "Critico",
      high: "Alto",
      medium: "Medio",
      low: "Bajo",
    },
  }),
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `Idioma actual: ${message.currentLocale ?? "auto"}`,
        `Idiomas compatibles: ${message.supportedLocales.join(", ")}`,
        "Uso:",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `Idioma no valido: ${message.requestedLocale ?? ""}`,
        `Idiomas compatibles: ${message.supportedLocales.join(", ")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "Idioma de alertas: automatico",
        `Idioma guardado: ${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `Idioma de alertas: ${message.requestedLocale ?? message.savedLocale ?? "es-ES"}`,
      `Idioma guardado: ${message.savedLocale ?? message.requestedLocale ?? "es-ES"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    return message.mode === "confirm"
      ? [
          "Accion peligrosa: esto actualiza OpenClaw y reinicia el Gateway. La sesion actual puede desconectarse en unos segundos.",
          `Version objetivo: ${message.target ?? "latest"}`,
          "Para continuar, ejecute esto dentro de 60 segundos:",
          `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "Argumentos de confirmacion no validos. Ejecute primero /sec_openclaw_upgrade para obtener un token."
        : message.mode === "expired"
          ? "El token de confirmacion ha caducado. Ejecute /sec_openclaw_upgrade otra vez."
          : message.mode === "invalid_token"
            ? "Token de confirmacion incorrecto. Use el token devuelto por el /sec_openclaw_upgrade mas reciente."
            : message.mode === "launch_started"
              ? [
                  "La actualizacion se inicio en segundo plano. El Gateway se reiniciara en unos segundos y la sesion actual puede desconectarse.",
                  `Version objetivo: ${message.target ?? "latest"}`,
                  `config_backup: ${message.backupPath ?? "unavailable"}`,
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/sec_openclaw_upgrade solo es compatible con Windows, macOS y Linux."
                : message.mode === "launch_in_progress"
                  ? "Ya se esta iniciando una tarea de actualizacion. Intentalo de nuevo en breve."
                  : `No se pudo iniciar la actualizacion: ${message.error ?? "error desconocido"}`;
  },
};
