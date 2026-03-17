import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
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
      const result = await deps.operations.readBlockStats(parsePositiveInt(commandArgs(ctx), 100));
      return { text: JSON.stringify(result, null, 2) };
    },
  };
}
