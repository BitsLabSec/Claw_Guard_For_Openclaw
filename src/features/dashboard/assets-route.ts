import { readDashboardAsset } from "../../dashboard/http.js";
import type { OpenClawPluginHttpRouteParams } from "../../openclaw.js";
import { DASHBOARD_ASSET_PATH } from "./constants.js";

// Serve built dashboard assets through one dedicated route module.
export function createDashboardAssetsRoute(): OpenClawPluginHttpRouteParams {
  return {
    path: DASHBOARD_ASSET_PATH,
    auth: "gateway",
    match: "prefix",
    handler: async (req, res) => {
      if ((req.method ?? "GET").toUpperCase() !== "GET") {
        res.statusCode = 405;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Method Not Allowed");
        return true;
      }
      const pathname = new URL(req.url ?? DASHBOARD_ASSET_PATH, "http://localhost").pathname;
      const assetName = pathname.slice(DASHBOARD_ASSET_PATH.length + 1);
      const asset = readDashboardAsset(assetName);
      if (!asset) {
        res.statusCode = 404;
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.end("Not Found");
        return true;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", asset.contentType);
      res.setHeader("Cache-Control", "no-store");
      res.end(asset.body);
      return true;
    },
  };
}
