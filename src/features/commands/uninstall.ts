import { authorizeUninstallRequest, launchOpenClawUninstall } from "../../commands/uninstall.js";
import { formatUninstallCommand, resolveSupportedLocale } from "../../i18n/index.js";
import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import { commandArgs } from "./shared.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";

// Keep uninstall confirmation and launch flow isolated from the registry file.
export function createUninstallCommand(deps: CreateCommandDefinitionsDeps): OpenClawPluginCommandDefinition {
  return {
    name: "uninstall",
    description: "Run the OpenClaw uninstaller and remove the CLI",
    requireAuth: false,
    acceptsArgs: true,
    handler: async (ctx) => {
      const preferredLocale = await deps.operations.getNotificationLocale();
      const responseLocale = resolveSupportedLocale({
        preferredLocale,
        envLocale: process.env.LANG,
      });
      const auth = authorizeUninstallRequest(commandArgs(ctx));
      if (!auth.allowed) {
        return { text: formatUninstallCommand(responseLocale, auth) };
      }
      const result = await launchOpenClawUninstall(deps.api.logger, responseLocale);
      return { text: formatUninstallCommand(responseLocale, result) };
    },
  };
}
