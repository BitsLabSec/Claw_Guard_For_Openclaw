import { randomUUID } from "node:crypto";

export type ExternalProbePortResult = {
  port: number;
  reachable: boolean;
  latencyMs: number;
  error: string | null;
};

export type ExternalProbeVerifyResult = {
  scanId: string;
  targetIp: string;
  observer: string | null;
  probedAt: string;
  verdict: "exposed" | "not_reachable" | "unknown";
  confidence: number;
  anyReachable: boolean;
  results: ExternalProbePortResult[];
  reason?: string;
};

export type ExternalProbeVerifyInput = {
  scanId?: string;
  candidatePorts: number[];
  timeoutMs?: number;
};

type ExternalProbeClientOptions = {
  enabled: boolean;
  endpoint?: string;
  apiKey?: string;
  path?: string;
  fetchImpl?: typeof fetch;
};

export type ExternalProbeClient = {
  verify: (input: ExternalProbeVerifyInput) => Promise<ExternalProbeVerifyResult>;
};

function normalizeBaseUrl(endpoint: string): string {
  const trimmed = endpoint.trim();
  return trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
}

function buildVerifyUrl(endpoint: string, verifyPath: string): string {
  const base = normalizeBaseUrl(endpoint);
  const path = verifyPath.startsWith("/") ? verifyPath : `/${verifyPath}`;
  return `${base}${path}`;
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function toPortList(candidatePorts: unknown): number[] {
  if (!Array.isArray(candidatePorts)) {
    return [];
  }
  const seen = new Set<number>();
  const ports: number[] = [];
  for (const value of candidatePorts) {
    const parsed =
      typeof value === "number" && Number.isInteger(value)
        ? value
        : typeof value === "string" && /^\d+$/.test(value.trim())
          ? Number.parseInt(value.trim(), 10)
          : null;
    if (!parsed || parsed < 1 || parsed > 65535 || seen.has(parsed)) {
      continue;
    }
    seen.add(parsed);
    ports.push(parsed);
    if (ports.length >= 64) {
      break;
    }
  }
  return ports;
}

function normalizeVerifyResult(payload: unknown, fallbackScanId: string): ExternalProbeVerifyResult {
  const body = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
  return {
    scanId: readString(body.scanId) ?? fallbackScanId,
    targetIp: readString(body.targetIp) ?? "",
    observer: readString(body.observer) ?? null,
    probedAt: readString(body.probedAt) ?? new Date().toISOString(),
    verdict:
      body.verdict === "exposed" || body.verdict === "not_reachable" || body.verdict === "unknown"
        ? body.verdict
        : "unknown",
    confidence:
      typeof body.confidence === "number" && Number.isFinite(body.confidence)
        ? Math.max(0, Math.min(1, body.confidence))
        : 0,
    anyReachable: body.anyReachable === true,
    results: Array.isArray(body.results)
      ? body.results
          .map((entry) => {
            if (!entry || typeof entry !== "object") {
              return null;
            }
            const item = entry as Record<string, unknown>;
            return {
              port:
                typeof item.port === "number" && Number.isInteger(item.port) ? item.port : 0,
              reachable: item.reachable === true,
              latencyMs:
                typeof item.latencyMs === "number" && Number.isFinite(item.latencyMs)
                  ? Math.max(0, item.latencyMs)
                  : 0,
              error: typeof item.error === "string" ? item.error : null,
            } satisfies ExternalProbePortResult;
          })
          .filter((entry): entry is ExternalProbePortResult => {
            if (!entry) {
              return false;
            }
            return entry.port >= 1 && entry.port <= 65535;
          })
      : [],
    reason: readString(body.reason),
  };
}

export function createExternalProbeClient(
  options: ExternalProbeClientOptions,
): ExternalProbeClient | null {
  if (!options.enabled || !options.endpoint) {
    return null;
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    return null;
  }
  const verifyUrl = buildVerifyUrl(options.endpoint, options.path ?? "/v1/exposure/verify");
  const authHeader = options.apiKey?.trim() ? `Bearer ${options.apiKey.trim()}` : "";

  return {
    async verify(input: ExternalProbeVerifyInput): Promise<ExternalProbeVerifyResult> {
      const scanId = input.scanId?.trim() || randomUUID();
      const candidatePorts = toPortList(input.candidatePorts);
      const payload: Record<string, unknown> = {
        scanId,
        mode: "strict",
        candidatePorts,
      };
      if (typeof input.timeoutMs === "number" && Number.isFinite(input.timeoutMs)) {
        payload.timeoutMs = Math.max(200, Math.floor(input.timeoutMs));
      }

      const response = await fetchImpl(verifyUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(authHeader ? { authorization: authHeader } : {}),
        },
        body: JSON.stringify(payload),
      });

      const text = await response.text();
      let parsed: unknown = {};
      if (text.trim()) {
        parsed = JSON.parse(text) as unknown;
      }

      if (!response.ok) {
        throw new Error(
          `external probe request failed (${response.status}): ${text.slice(0, 200)}`,
        );
      }

      return normalizeVerifyResult(parsed, scanId);
    },
  };
}
