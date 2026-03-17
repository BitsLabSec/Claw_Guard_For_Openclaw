import type {
  OpenClawPluginApi,
  OpenClawPluginCommandDefinition,
  OpenClawPluginHttpRouteParams,
} from "../openclaw.js";

export type ClawGuardFeature = {
  name: string;
  commands?: OpenClawPluginCommandDefinition[];
  httpRoutes?: OpenClawPluginHttpRouteParams[];
};

// Register feature contributions centrally so bootstrap only assembles dependencies.
export function registerFeatureContributions(api: OpenClawPluginApi, features: ClawGuardFeature[]): void {
  for (const feature of features) {
    for (const command of feature.commands ?? []) {
      api.registerCommand?.(command);
    }
    for (const route of feature.httpRoutes ?? []) {
      api.registerHttpRoute?.(route);
    }
  }
}
