import { createCommandsFeature, type CreateCommandDefinitionsDeps } from "./commands/feature.js";
import { createDashboardFeature } from "./dashboard/index.js";
import type { DashboardFeatureDeps } from "./dashboard/types.js";
import type { ClawGuardFeature } from "./types.js";

export type CreateClawGuardFeaturesDeps = {
  commands: CreateCommandDefinitionsDeps;
  dashboard: DashboardFeatureDeps;
};

export function createClawGuardFeatures(deps: CreateClawGuardFeaturesDeps): ClawGuardFeature[] {
  return [
    createCommandsFeature(deps.commands),
    createDashboardFeature(deps.dashboard),
  ];
}
