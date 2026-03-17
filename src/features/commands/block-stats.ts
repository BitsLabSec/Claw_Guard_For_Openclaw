import { formatBlockStatsCommand, resolveSupportedLocale } from "../../i18n/index.js";
import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import type { BlockStatsCommandResult } from "../../i18n/block-stats.js";
import { commandArgs, parsePositiveInt } from "./shared.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";

// Keep block statistics formatting isolated from the command registry.
export function createBlockStatsCommand(deps: CreateCommandDefinitionsDeps): OpenClawPluginCommandDefinition {
  return {
    name: "sec_block_stats",
    description: "Summarize recent block/warn audit decisions",
    requireAuth: false,
    acceptsArgs: true,
    handler: async (ctx) => {
      const preferredLocale = await deps.operations.getNotificationLocale();
      const responseLocale = resolveSupportedLocale({
        preferredLocale,
        envLocale: process.env.LANG,
      });
      const result = await deps.operations.readBlockStats(
        parsePositiveInt(commandArgs(ctx), 100),
      ) as BlockStatsCommandResult;
      return { text: formatBlockStatsCommand(responseLocale, result) };
    },
  };
}
