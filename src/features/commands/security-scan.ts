import { formatSecurityScanCommand, resolveSupportedLocale } from "../../i18n/index.js";
import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import type { SecurityScanCommandResult } from "../../i18n/security-scan.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";

// Keep the chat command focused on config risk so the dashboard owns the broader multi-scan workflow.
export function createSecurityScanCommand(deps: CreateCommandDefinitionsDeps): OpenClawPluginCommandDefinition {
  return {
    name: "sec_scan",
    description: "Run the full local security scan suite against OpenClaw config",
    requireAuth: false,
    handler: async () => {
      const preferredLocale = await deps.operations.getNotificationLocale();
      const responseLocale = resolveSupportedLocale({
        preferredLocale,
        envLocale: process.env.LANG,
      });
      const config = await deps.operations.runConfigScan() as SecurityScanCommandResult["config"];
      const result: SecurityScanCommandResult = {
        ok: true,
        scannedAt: config?.scannedAt ?? new Date().toISOString(),
        config,
      };
      return { text: formatSecurityScanCommand(responseLocale, result) };
    },
  };
}
