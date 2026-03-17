import { renderDashboardHtml, sendHtml } from "../../dashboard/http.js";
import { getDashboardMessages } from "../../i18n/dashboard.js";
import { resolveSupportedLocale } from "../../i18n/index.js";
import type { OpenClawPluginHttpRouteParams } from "../../openclaw.js";
import { DASHBOARD_ACTION_PATH, DASHBOARD_PAGE_PATH, DASHBOARD_STATUS_PATH } from "./constants.js";
import { headerValue } from "./request.js";
import type { DashboardFeatureDeps } from "./types.js";

// Render the dashboard shell and locale selection in a dedicated page route.
export function createDashboardPageRoute(deps: DashboardFeatureDeps): OpenClawPluginHttpRouteParams {
  return {
    path: DASHBOARD_PAGE_PATH,
    auth: "gateway",
    handler: async (req, res) => {
      if ((req.method ?? "GET").toUpperCase() !== "GET") {
        res.statusCode = 405;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Method Not Allowed");
        return true;
      }
      const url = new URL(req.url ?? DASHBOARD_PAGE_PATH, "http://localhost");
      const preferredLocale = await deps.getNotificationLocale();
      const locale = resolveSupportedLocale({
        preferredLocale: url.searchParams.get("lang") ?? preferredLocale,
        envLocale: process.env.LANG,
        acceptLanguage: headerValue(req.headers, "accept-language"),
      });
      sendHtml(
        res,
        200,
        renderDashboardHtml(
          DASHBOARD_STATUS_PATH,
          DASHBOARD_ACTION_PATH,
          getDashboardMessages(locale),
        ),
      );
      return true;
    },
  };
}
