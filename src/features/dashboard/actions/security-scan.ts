import type { DashboardActionHandler, DashboardFeatureDeps } from "../types.js";

// Reuse the shared scan orchestration so dashboard and command output stay aligned.
export function createSecurityScanAction(deps: DashboardFeatureDeps): DashboardActionHandler {
  return async () => deps.service.runSecurityScan();
}
