import type { DashboardRouteRequest } from "./types.js";

// Read one header name without repeating array coercion in each route.
export function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  const value = headers?.[name];
  if (Array.isArray(value)) {
    return value[0];
  }
  return typeof value === "string" ? value : undefined;
}

// Normalize dashboard request bodies into UTF-8 text for JSON actions.
export async function readRequestBody(req: DashboardRouteRequest): Promise<string> {
  if (typeof req.body === "string") {
    return req.body;
  }
  if (req.body instanceof Uint8Array) {
    return Buffer.from(req.body).toString("utf8");
  }
  return "";
}
