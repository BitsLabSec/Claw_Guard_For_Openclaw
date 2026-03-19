import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import { createBlockStatsCommand } from "./block-stats.js";
import { createClawUpgradeCommand } from "./claw-upgrade.js";
import { createHelpCommand } from "./help.js";
import { createLanguageCommand } from "./language.js";
import { createSecurityScanCommand } from "./security-scan.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";
import { withClawGuardTitle } from "./shared.js";
import { createUninstallCommand } from "./uninstall.js";

// Keep command registration declarative so bootstrap only wires dependencies.
export function createCommandDefinitions(
  deps: CreateCommandDefinitionsDeps,
): OpenClawPluginCommandDefinition[] {
  return [
    createHelpCommand(deps),
    createLanguageCommand(deps),
    //createUninstallCommand(deps),
    //createClawUpgradeCommand(deps),
    createSecurityScanCommand(deps),
    createBlockStatsCommand(deps),
  ].map((command) => ({
    ...command,
    handler: (ctx) => {
      const decorate = (result: Awaited<ReturnType<typeof command.handler>>) => {
        if (!result || typeof result !== "object" || !("text" in result) || typeof result.text !== "string") {
          return result;
        }
        return {
          ...result,
          text: withClawGuardTitle(result.text),
        };
      };
      const result = command.handler(ctx);
      if (result && typeof result === "object" && "then" in result && typeof result.then === "function") {
        return result.then((resolved: Awaited<ReturnType<typeof command.handler>>) => decorate(resolved));
      }
      if (!result || typeof result !== "object" || !("text" in result) || typeof result.text !== "string") {
        return result;
      }
      return decorate(result);
    },
  }));
}
