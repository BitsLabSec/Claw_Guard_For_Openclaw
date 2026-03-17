import { readRequestBody } from "../request.js";
import type { DashboardActionHandler, DashboardFeatureDeps } from "../types.js";

// Parse dashboard settings payloads outside the route registry file.
export function createSettingsAction(deps: DashboardFeatureDeps): DashboardActionHandler {
  return async (req) => {
    const rawBody = await readRequestBody(req);
    const payload = rawBody ? (JSON.parse(rawBody) as unknown) : {};
    return deps.service.applySettings(payload);
  };
}
