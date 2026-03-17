import { sendJson } from "../../dashboard/http.js";
import type { OpenClawPluginHttpRouteParams } from "../../openclaw.js";
import { createPauseAction } from "./actions/pause.js";
import { createResumeAction } from "./actions/resume.js";
import { createSecurityScanAction } from "./actions/security-scan.js";
import { createSettingsAction } from "./actions/settings.js";
import { DASHBOARD_ACTION_PATH } from "./constants.js";
import type { DashboardActionHandler, DashboardFeatureDeps } from "./types.js";

// Dispatch dashboard POST actions through one route backed by per-action modules.
export function createDashboardActionRoute(deps: DashboardFeatureDeps): OpenClawPluginHttpRouteParams {
  const actions: Record<string, DashboardActionHandler> = {
    pause: createPauseAction(deps),
    resume: createResumeAction(deps),
    "security-scan": createSecurityScanAction(deps),
    settings: createSettingsAction(deps),
  };

  return {
    path: DASHBOARD_ACTION_PATH,
    auth: "gateway",
    match: "prefix",
    handler: async (req, res) => {
      if ((req.method ?? "GET").toUpperCase() !== "POST") {
        sendJson(res, 405, { error: "method_not_allowed" });
        return true;
      }
      const pathname = new URL(req.url ?? DASHBOARD_ACTION_PATH, "http://localhost").pathname;
      const action = pathname.slice(DASHBOARD_ACTION_PATH.length + 1);
      const handler = actions[action];
      if (!handler) {
        sendJson(res, 404, { error: "unknown_action", action });
        return true;
      }
      try {
        sendJson(res, 200, await handler(req));
      } catch (error) {
        if (action === "settings") {
          sendJson(res, 400, { error: "invalid_settings_payload", detail: String(error) });
          return true;
        }
        throw error;
      }
      return true;
    },
  };
}
