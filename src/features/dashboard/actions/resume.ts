import type { DashboardActionHandler, DashboardFeatureDeps } from "../types.js";

// Map the resume dashboard action to the shared pause runtime.
export function createResumeAction(deps: DashboardFeatureDeps): DashboardActionHandler {
  return async () => deps.service.runResume();
}
