import { authorizeUpgradeRequest } from "../../commands/upgrade.js";
import { resolveSupportedLocale } from "../../i18n/index.js";
import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import { commandArgs } from "./shared.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";

// Wrap upgrade confirmation so the registry only wires the command list.
export function createClawUpgradeCommand(deps: CreateCommandDefinitionsDeps): OpenClawPluginCommandDefinition {
  return {
    name: "sec_openclaw_upgrade",
    description: "Upgrade OpenClaw and restart Gateway",
    requireAuth: true,
    acceptsArgs: true,
    handler: async (ctx) => {
      const locale = resolveSupportedLocale({
        preferredLocale: await deps.operations.getNotificationLocale(),
        envLocale: process.env.LANG,
      });
      const auth = authorizeUpgradeRequest(commandArgs(ctx), locale);
      if (!auth.allowed) {
        return { text: auth.message };
      }
      const result = await deps.operations.runUpgradeLaunch(auth.target, locale);
      return { text: result.message };
    },
  };
}
