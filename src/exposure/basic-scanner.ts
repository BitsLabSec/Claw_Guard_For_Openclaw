import { randomUUID } from "node:crypto";
import net from "node:net";
import os from "node:os";
import type { ExternalProbeVerifyResult } from "./external-probe-client.js";
import type {
  ExposureFinding,
  ExposureReport,
  ExposureScanMode,
  ExposureScanOptions,
  ExposureScanner,
  ExposureSummary,
} from "./types.js";

type RecordValue = Record<string, unknown>;

type ProbeTcpFn = (host: string, port: number, timeoutMs: number) => Promise<boolean>;
type ExternalProbeFn = (input: {
  scanId: string;
  candidatePorts: number[];
  timeoutMs?: number;
}) => Promise<ExternalProbeVerifyResult>;

type BasicExposureScannerDeps = {
  probeTcp?: ProbeTcpFn;
  networkInterfaces?: () => NodeJS.Dict<os.NetworkInterfaceInfo[]>;
  defaultTimeoutMs?: number;
  externalProbe?: ExternalProbeFn;
};

const LOOPBACK_VALUES = new Set(["loopback", "localhost", "127.0.0.1", "::1"]);
const PUBLIC_BIND_VALUES = new Set(["0.0.0.0", "::", "public"]);
const WEAK_SECRET_VALUES = new Set([
  "token",
  "password",
  "shared-secret",
  "changeme",
  "openclaw",
  "admin",
  "123456",
  "12345678",
  "qwerty",
  "ollama",
]);

const NON_BLOCKING_LOW_IDS = new Set([
  "runtime-probe-skipped-no-port",
  "runtime-probe-skipped-no-interface",
  "external-probe-unavailable",
  "external-probe-not-reachable",
  "external-probe-skipped-no-port",
  "external-probe-error",
]);

function isRecord(value: unknown): value is RecordValue {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asRecord(value: unknown): RecordValue {
  return isRecord(value) ? value : {};
}

function readString(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function readLowerString(value: unknown): string | undefined {
  return readString(value)?.toLowerCase();
}

function normalizeHost(rawHost: string): string {
  return rawHost.trim().toLowerCase().replace(/^\[(.+)\]$/, "$1").split("%")[0];
}

function isLoopbackHost(rawHost: string | undefined): boolean {
  if (!rawHost) {
    return true;
  }
  const host = normalizeHost(rawHost);
  return LOOPBACK_VALUES.has(host) || host.startsWith("127.");
}

function isPublicBind(rawBind: string | undefined): boolean {
  if (!rawBind) {
    return false;
  }
  return PUBLIC_BIND_VALUES.has(normalizeHost(rawBind));
}

function parsePort(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value)) {
    if (value >= 1 && value <= 65535) {
      return value;
    }
    return undefined;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    if (parsed >= 1 && parsed <= 65535) {
      return parsed;
    }
  }
  return undefined;
}

function parseHostPort(input: string): { host?: string; port?: number } {
  const value = input.trim();
  if (!value) {
    return {};
  }
  try {
    const parsed = new URL(value.includes("://") ? value : `tcp://${value}`);
    const port = parsePort(parsed.port);
    return { host: parsed.hostname || undefined, port };
  } catch {
    const ipv6Match = value.match(/^\[([^\]]+)\](?::(\d+))?$/);
    if (ipv6Match) {
      return {
        host: ipv6Match[1],
        port: parsePort(ipv6Match[2]),
      };
    }
    const parts = value.split(":");
    if (parts.length === 2) {
      return {
        host: parts[0] || undefined,
        port: parsePort(parts[1]),
      };
    }
  }
  return {};
}

function looksLikeEnvReference(value: string): boolean {
  const trimmed = value.trim();
  return /^\$\{[^}]+\}$/.test(trimmed) || /^\$[A-Z0-9_]+$/i.test(trimmed);
}

function isWeakSecret(raw: string | undefined): boolean {
  const value = raw?.trim();
  if (!value) {
    return true;
  }
  if (looksLikeEnvReference(value)) {
    return false;
  }
  const lower = value.toLowerCase();
  if (value.length < 16) {
    return true;
  }
  if (WEAK_SECRET_VALUES.has(lower)) {
    return true;
  }
  if (/^(.)\1+$/.test(value)) {
    return true;
  }
  return false;
}

function hasStrongGatewayAuth(gateway: RecordValue): boolean {
  const auth = asRecord(gateway.auth);
  const mode = readLowerString(auth.mode);
  const token = readString(auth.token);
  const password = readString(auth.password);
  if (mode === "off" || mode === "none") {
    return false;
  }
  if (mode === "password") {
    return !isWeakSecret(password);
  }
  if (!mode || mode === "token") {
    return !isWeakSecret(token);
  }
  return !isWeakSecret(token) || !isWeakSecret(password);
}

function collectBindCandidates(config: RecordValue): string[] {
  const gateway = asRecord(config.gateway);
  const bindSet = new Set<string>();
  const bind = readString(gateway.bind);
  if (bind) {
    bindSet.add(bind);
  }
  const host = readString(gateway.host);
  if (host) {
    bindSet.add(host);
  }
  const listen = readString(gateway.listen);
  if (listen) {
    const parsed = parseHostPort(listen);
    if (parsed.host) {
      bindSet.add(parsed.host);
    }
  }
  return [...bindSet];
}

function collectCandidatePorts(config: RecordValue): number[] {
  const ports = new Set<number>();
  const gateway = asRecord(config.gateway);
  const controlUi = asRecord(gateway.controlUi);
  const remote = asRecord(gateway.remote);

  const addPort = (value: unknown): void => {
    const port = parsePort(value);
    if (port) {
      ports.add(port);
    }
  };

  addPort(gateway.port);
  addPort(controlUi.port);
  addPort(remote.port);

  const listen = readString(gateway.listen);
  if (listen) {
    addPort(parseHostPort(listen).port);
  }

  const bind = readString(gateway.bind);
  if (bind) {
    addPort(parseHostPort(bind).port);
  }

  const remoteUrl = readString(remote.url);
  if (remoteUrl) {
    try {
      const parsed = new URL(remoteUrl);
      addPort(parsed.port);
    } catch {
      // ignore invalid URL
    }
  }

  return [...ports].sort((a, b) => a - b);
}

function collectInsecureHttpPaths(
  value: unknown,
  prefix = "",
  out: string[] = [],
): string[] {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => {
      collectInsecureHttpPaths(entry, `${prefix}[${index}]`, out);
    });
    return out;
  }
  if (!isRecord(value)) {
    return out;
  }
  for (const [key, field] of Object.entries(value)) {
    const nextPath = prefix ? `${prefix}.${key}` : key;
    if (isRecord(field) || Array.isArray(field)) {
      collectInsecureHttpPaths(field, nextPath, out);
      continue;
    }
    if (typeof field === "string" && field.toLowerCase().includes("http://")) {
      out.push(nextPath);
    }
  }
  return out;
}

function addFinding(findings: ExposureFinding[], finding: ExposureFinding): void {
  findings.push(finding);
}

function summarize(findings: ExposureFinding[]): ExposureSummary {
  const summary: ExposureSummary = { high: 0, medium: 0, low: 0 };
  for (const finding of findings) {
    summary[finding.severity] += 1;
  }
  return summary;
}

function resolveStatus(
  findings: ExposureFinding[],
  summary: ExposureSummary,
  mode: ExposureScanMode,
  externalEvaluated: boolean,
): ExposureReport["status"] {
  if (findings.some((finding) => finding.id === "external-public-reachable")) {
    return "exposed";
  }
  if (summary.high > 0 || summary.medium > 0) {
    return "risk";
  }
  if (summary.low > 0) {
    const lowBlocking = findings.some((finding) => !NON_BLOCKING_LOW_IDS.has(finding.id));
    if (lowBlocking) {
      return "risk";
    }
    if (
      mode === "strict" &&
      externalEvaluated &&
      !findings.some((finding) => finding.id === "external-probe-error")
    ) {
      return "safe";
    }
    return "unknown";
  }
  if (mode === "standard") {
    return "safe";
  }
  if (mode === "strict" && externalEvaluated) {
    return "safe";
  }
  return "unknown";
}

function resolveConfidence(
  mode: ExposureScanMode,
  status: ExposureReport["status"],
  summary: ExposureSummary,
  externalEvaluated: boolean,
): number {
  if (status === "exposed") {
    return 0.98;
  }
  if (status === "risk") {
    if (summary.high > 0) {
      return 0.85;
    }
    return 0.7;
  }
  if (status === "safe") {
    if (mode === "strict" && externalEvaluated) {
      return 0.9;
    }
    return mode === "standard" ? 0.75 : 0.6;
  }
  if (mode === "quick") {
    return 0.4;
  }
  if (mode === "strict") {
    return 0.55;
  }
  return 0.5;
}

function buildRecommendations(findings: ExposureFinding[], mode: ExposureScanMode): string[] {
  const recommendations = new Set<string>();
  for (const finding of findings) {
    if (finding.id === "public-bind-detected") {
      recommendations.add('Set `gateway.bind` to `loopback` unless explicit remote access is required.');
    }
    if (finding.id === "gateway-auth-disabled") {
      recommendations.add("Enable gateway authentication (token/password) before non-loopback access.");
    }
    if (finding.id === "gateway-auth-weak-on-non-loopback") {
      recommendations.add("Use a long random token/password when bind is non-loopback.");
    }
    if (finding.id === "insecure-http-detected") {
      recommendations.add("Migrate sensitive endpoints from http:// to https:// or localhost-only access.");
    }
    if (finding.id === "runtime-non-loopback-reachable") {
      recommendations.add(
        "Restrict listening interfaces or add host firewall rules to block untrusted ingress.",
      );
    }
    if (finding.id === "tailscale-funnel-enabled") {
      recommendations.add("Review Tailscale funnel usage and enforce strong auth before exposure.");
    }
    if (finding.id === "runtime-probe-skipped-no-port") {
      recommendations.add(
        "Set an explicit gateway/control UI port in config to enable runtime exposure probing.",
      );
    }
    if (finding.id === "external-public-reachable") {
      recommendations.add(
        "Public reachability was confirmed by external probe. Close public ingress or restrict exposure to trusted networks.",
      );
    }
    if (finding.id === "external-probe-error") {
      recommendations.add(
        "Strict external probe failed. Validate intel.endpoint connectivity and CLAW_GUARD_SERVER_API_KEY.",
      );
    }
    if (finding.id === "external-probe-unavailable") {
      recommendations.add(
        "Configure intel.uploadEnabled=true and intel.endpoint to enable strict external validation.",
      );
    }
  }
  if (mode !== "strict") {
    recommendations.add("Run `sec_exposure_scan strict` after external probe is configured.");
  }
  return [...recommendations];
}

async function defaultProbeTcp(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    const socket = net.createConnection({ host, port });
    const cleanup = () => {
      socket.removeAllListeners();
      socket.destroy();
    };
    const timer = setTimeout(() => {
      cleanup();
      resolve(false);
    }, timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      cleanup();
      resolve(true);
    });
    socket.once("error", () => {
      clearTimeout(timer);
      cleanup();
      resolve(false);
    });
  });
}

function collectNonLoopbackHosts(
  networkInterfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>,
): string[] {
  const hosts = new Set<string>();
  for (const ifaceEntries of Object.values(networkInterfaces)) {
    for (const iface of ifaceEntries ?? []) {
      if (iface.internal) {
        continue;
      }
      if (iface.family !== "IPv4" && iface.family !== "IPv6") {
        continue;
      }
      if (!iface.address) {
        continue;
      }
      hosts.add(iface.address);
    }
  }
  return [...hosts];
}

async function collectRuntimeFindings(params: {
  findings: ExposureFinding[];
  candidatePorts: number[];
  timeoutMs: number;
  probeTcp: ProbeTcpFn;
  networkInterfaces: () => NodeJS.Dict<os.NetworkInterfaceInfo[]>;
}): Promise<void> {
  const { findings, candidatePorts, timeoutMs, probeTcp, networkInterfaces } = params;
  if (candidatePorts.length === 0) {
    addFinding(findings, {
      id: "runtime-probe-skipped-no-port",
      layer: "runtime",
      severity: "low",
      title: "Runtime port probe skipped because no candidate ports were found",
    });
    return;
  }

  const nonLoopbackHosts = collectNonLoopbackHosts(networkInterfaces()).slice(0, 12);
  if (nonLoopbackHosts.length === 0) {
    addFinding(findings, {
      id: "runtime-probe-skipped-no-interface",
      layer: "runtime",
      severity: "low",
      title: "Runtime port probe skipped because no non-loopback interfaces were found",
    });
    return;
  }

  const maxPorts = candidatePorts.slice(0, 12);
  const exposures: string[] = [];
  for (const host of nonLoopbackHosts) {
    for (const port of maxPorts) {
      // Sequential probing keeps scan behavior deterministic and lightweight.
      // eslint-disable-next-line no-await-in-loop
      const reachable = await probeTcp(host, port, timeoutMs);
      if (reachable) {
        exposures.push(`${host}:${port}`);
        if (exposures.length >= 5) {
          break;
        }
      }
    }
    if (exposures.length >= 5) {
      break;
    }
  }

  if (exposures.length > 0) {
    addFinding(findings, {
      id: "runtime-non-loopback-reachable",
      layer: "runtime",
      severity: "high",
      title: "Detected listening service reachable via non-loopback interfaces",
      details: `Reachable endpoints (sample): ${exposures.join(", ")}`,
    });
  }
}

async function collectExternalStrictFindings(params: {
  findings: ExposureFinding[];
  candidatePorts: number[];
  timeoutMs: number;
  externalProbe?: ExternalProbeFn;
}): Promise<boolean> {
  const { findings, candidatePorts, timeoutMs, externalProbe } = params;
  if (!externalProbe) {
    addFinding(findings, {
      id: "external-probe-unavailable",
      layer: "external",
      severity: "low",
      title: "Strict mode requested but external probe is not configured yet",
    });
    return false;
  }

  if (candidatePorts.length === 0) {
    addFinding(findings, {
      id: "external-probe-skipped-no-port",
      layer: "external",
      severity: "low",
      title: "External probe skipped because no candidate ports were found",
    });
    return false;
  }

  try {
    const probe = await externalProbe({
      scanId: randomUUID(),
      candidatePorts,
      timeoutMs,
    });

    if (probe.anyReachable || probe.verdict === "exposed") {
      const reachablePorts = probe.results
        .filter((entry) => entry.reachable)
        .map((entry) => entry.port)
        .slice(0, 8);
      addFinding(findings, {
        id: "external-public-reachable",
        layer: "external",
        severity: "high",
        title: "External probe confirmed public network reachability",
        details:
          reachablePorts.length > 0
            ? `Target ${probe.targetIp} reachable on ports: ${reachablePorts.join(", ")}`
            : `Target ${probe.targetIp} was reachable from external probe.`,
      });
    } else {
      const checkedPorts = probe.results.map((entry) => entry.port).slice(0, 12);
      addFinding(findings, {
        id: "external-probe-not-reachable",
        layer: "external",
        severity: "low",
        title: "External probe did not detect public reachability on candidate ports",
        details:
          checkedPorts.length > 0
            ? `Target ${probe.targetIp} checked ports: ${checkedPorts.join(", ")}`
            : `Target ${probe.targetIp} had no valid candidate ports.`,
      });
    }
    return true;
  } catch (error) {
    addFinding(findings, {
      id: "external-probe-error",
      layer: "external",
      severity: "low",
      title: "External strict probe request failed",
      details: String(error),
    });
    return false;
  }
}

function collectConfigFindings(params: {
  findings: ExposureFinding[];
  config: RecordValue;
}): number[] {
  const { findings, config } = params;
  const gateway = asRecord(config.gateway);
  const bindCandidates = collectBindCandidates(config);
  const normalizedBinds = bindCandidates.map((bind) => normalizeHost(bind));
  const hasNonLoopbackBind = normalizedBinds.some((bind) => !isLoopbackHost(bind));
  const hasPublicBind = normalizedBinds.some((bind) => isPublicBind(bind));

  if (hasPublicBind) {
    addFinding(findings, {
      id: "public-bind-detected",
      layer: "config",
      severity: "high",
      title: "Detected public network bind configuration",
      details: `Bind values: ${bindCandidates.join(", ")}`,
    });
  } else if (hasNonLoopbackBind) {
    addFinding(findings, {
      id: "non-loopback-bind-detected",
      layer: "config",
      severity: "medium",
      title: "Gateway bind includes non-loopback interfaces",
      details: `Bind values: ${bindCandidates.join(", ")}`,
    });
  }

  const auth = asRecord(gateway.auth);
  const authMode = readLowerString(auth.mode);
  if (authMode === "off" || authMode === "none") {
    addFinding(findings, {
      id: "gateway-auth-disabled",
      layer: "config",
      severity: "high",
      title: "Gateway authentication is disabled",
      details: `Detected auth mode: ${authMode}.`,
    });
  }

  if (hasNonLoopbackBind && !hasStrongGatewayAuth(gateway)) {
    addFinding(findings, {
      id: "gateway-auth-weak-on-non-loopback",
      layer: "config",
      severity: "high",
      title: "Gateway uses non-loopback bind without strong authentication",
    });
  }

  const tailscale = asRecord(gateway.tailscale);
  if (readLowerString(tailscale.mode) === "funnel") {
    addFinding(findings, {
      id: "tailscale-funnel-enabled",
      layer: "config",
      severity: "high",
      title: "Tailscale funnel may expose services to public internet",
    });
  }

  const insecureHttpPaths = collectInsecureHttpPaths(config);
  if (insecureHttpPaths.length > 0) {
    addFinding(findings, {
      id: "insecure-http-detected",
      layer: "config",
      severity: "low",
      title: "Detected non-TLS endpoint in configuration",
      details: `Paths: ${insecureHttpPaths.slice(0, 8).join(", ")}`,
    });
  }

  return collectCandidatePorts(config);
}

function sortFindings(findings: ExposureFinding[]): void {
  const rank: Record<ExposureFinding["severity"], number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  findings.sort((a, b) => {
    const left = rank[a.severity] - rank[b.severity];
    if (left !== 0) {
      return left;
    }
    return a.id.localeCompare(b.id);
  });
}

export function createBasicExposureScanner(
  loadConfig: () => Promise<unknown>,
  deps: BasicExposureScannerDeps = {},
): ExposureScanner {
  const probeTcp = deps.probeTcp ?? defaultProbeTcp;
  const networkInterfaces = deps.networkInterfaces ?? os.networkInterfaces;
  const defaultTimeoutMs =
    typeof deps.defaultTimeoutMs === "number" && Number.isFinite(deps.defaultTimeoutMs)
      ? Math.max(100, Math.floor(deps.defaultTimeoutMs))
      : 350;

  return {
    async scan(options?: ExposureScanOptions): Promise<ExposureReport> {
      const scannedAt = new Date().toISOString();
      const mode: ExposureScanMode = options?.mode ?? "standard";
      const timeoutMs =
        typeof options?.timeoutMs === "number" && Number.isFinite(options.timeoutMs)
          ? Math.max(100, Math.floor(options.timeoutMs))
          : defaultTimeoutMs;

      const findings: ExposureFinding[] = [];
      let candidatePorts: number[] = [];
      let externalEvaluated = false;
      const cfg = await loadConfig().catch(() => undefined);
      if (!isRecord(cfg)) {
        findings.push({
          id: "config-unavailable",
          layer: "config",
          severity: "high",
          title: "OpenClaw config is unavailable or malformed",
        });
      } else {
        candidatePorts = collectConfigFindings({ findings, config: cfg });
        if (mode !== "quick") {
          await collectRuntimeFindings({
            findings,
            candidatePorts,
            timeoutMs,
            probeTcp,
            networkInterfaces,
          });
        }
      }

      if (mode === "strict") {
        externalEvaluated = await collectExternalStrictFindings({
          findings,
          candidatePorts,
          timeoutMs,
          externalProbe: deps.externalProbe,
        });
      }

      sortFindings(findings);
      const summary = summarize(findings);
      const status = resolveStatus(findings, summary, mode, externalEvaluated);
      return {
        scannedAt,
        mode,
        status,
        confidence: resolveConfidence(mode, status, summary, externalEvaluated),
        summary,
        findings,
        recommendations: buildRecommendations(findings, mode),
      };
    },
  };
}
