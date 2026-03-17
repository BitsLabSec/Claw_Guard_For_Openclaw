import { formatSecurityScanCommand, resolveSupportedLocale } from "../../i18n/index.js";
import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import type { SecurityScanCommandResult } from "../../i18n/security-scan.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";

// Aggregate both local scanners behind one operator-facing command.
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
      const result = await deps.operations.runSecurityScan() as SecurityScanCommandResult;
      return { text: formatSecurityScanCommand(responseLocale, result) };
    },
  };
}
