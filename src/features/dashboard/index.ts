import { createDashboardActionRoute } from "./action-route.js";
import { createDashboardAssetsRoute } from "./assets-route.js";
import { createDashboardPageRoute } from "./page-route.js";
import { createDashboardStatusRoute } from "./status-route.js";
import type { DashboardFeatureDeps } from "./types.js";
import type { ClawGuardFeature } from "../types.js";

// Keep dashboard ownership inside one feature so page, routes, and settings evolve together.
export function createDashboardFeature(deps: DashboardFeatureDeps): ClawGuardFeature {
  return {
    name: "dashboard",
    httpRoutes: [
      createDashboardAssetsRoute(),
      createDashboardPageRoute(deps),
      createDashboardStatusRoute(deps),
      createDashboardActionRoute(deps),
    ],
  };
}
