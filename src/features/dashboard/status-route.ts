import { sendJson } from "../../dashboard/http.js";
import type { OpenClawPluginHttpRouteParams } from "../../openclaw.js";
import { DASHBOARD_STATUS_PATH } from "./constants.js";
import type { DashboardFeatureDeps } from "./types.js";

// Expose dashboard status through a dedicated status route.
export function createDashboardStatusRoute(deps: DashboardFeatureDeps): OpenClawPluginHttpRouteParams {
  return {
    path: DASHBOARD_STATUS_PATH,
    auth: "gateway",
    handler: async (req, res) => {
      if ((req.method ?? "GET").toUpperCase() !== "GET") {
        sendJson(res, 405, { error: "method_not_allowed" });
        return true;
      }
      sendJson(res, 200, await deps.service.buildStatus());
      return true;
    },
  };
}
