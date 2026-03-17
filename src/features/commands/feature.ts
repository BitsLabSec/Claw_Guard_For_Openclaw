import { createCommandDefinitions } from "./index.js";
import type { CreateCommandDefinitionsDeps } from "./types.js";
import type { ClawGuardFeature } from "../types.js";

export type { CreateCommandDefinitionsDeps } from "./types.js";

export function createCommandsFeature(deps: CreateCommandDefinitionsDeps): ClawGuardFeature {
  return {
    name: "commands",
    commands: createCommandDefinitions(deps),
  };
}
