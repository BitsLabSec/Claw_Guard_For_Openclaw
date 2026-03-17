import type { OpenClawPluginCommandDefinition } from "../../openclaw.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";

// Aggregate both local scanners behind one operator-facing command.
export function createSecurityScanCommand(deps: CreateCommandDefinitionsDeps): OpenClawPluginCommandDefinition {
  return {
    name: "sec_scan",
    description: "Run the full local security scan suite against OpenClaw config",
    requireAuth: false,
    handler: async () => ({ text: JSON.stringify(await deps.operations.runSecurityScan(), null, 2) }),
  };
}
