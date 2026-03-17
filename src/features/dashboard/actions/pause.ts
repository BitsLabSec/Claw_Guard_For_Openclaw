import type { DashboardActionHandler, DashboardFeatureDeps } from "../types.js";

// Map the pause dashboard action to the shared pause runtime.
export function createPauseAction(deps: DashboardFeatureDeps): DashboardActionHandler {
  return async () => deps.service.runPause();
}
