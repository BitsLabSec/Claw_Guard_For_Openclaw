import { buildHelpText } from "../../commands/help-sec.js";
import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";

// Build the help command without inlining it into the registry.
export function createHelpCommand(deps: CreateCommandDefinitionsDeps): OpenClawPluginCommandDefinition {
  return {
    name: "sec_help",
    description: "Show Claw Guard help",
    requireAuth: false,
    handler: () => ({ text: buildHelpText(deps.cfg) }),
  };
}
