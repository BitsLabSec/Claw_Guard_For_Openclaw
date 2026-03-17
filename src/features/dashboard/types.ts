import type { ClawGuardConfig } from "../../config/types.js";
import type { DashboardStatus } from "../../dashboard/http.js";
import type { OpenClawPluginHttpRouteHandler } from "../../openclaw.js";

export type DashboardFeatureService = {
  buildStatus: () => Promise<DashboardStatus>;
  runPause: () => Promise<unknown>;
  runResume: () => Promise<unknown>;
  runSecurityScan: () => Promise<unknown>;
  runConfigScan: () => Promise<unknown>;
  runExposureScan: () => Promise<unknown>;
  applySettings: (payload: unknown) => Promise<unknown>;
};

// Share dashboard dependencies across route and action modules.
export type DashboardFeatureDeps = {
  cfg: ClawGuardConfig;
  service: DashboardFeatureService;
  getNotificationLocale: () => Promise<string | undefined>;
};

// Reuse the route request shape inside helper and action modules.
export type DashboardRouteRequest = Parameters<OpenClawPluginHttpRouteHandler>[0];

export type DashboardActionHandler = (req: DashboardRouteRequest) => Promise<unknown>;
