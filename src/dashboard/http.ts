import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DashboardMessages } from "../i18n/dashboard.js";

type DashboardSummary = {
  total: number;
  blocked: number;
  warned: number;
  observed: number;
  uploaded: number;
  byKind: Record<string, number>;
};

type DashboardStatus = {
  pluginId: string;
  pluginName: string;
  version: string | null;
  generatedAt: string;
  config: {
    enabled: boolean;
    mode: string;
    installInterception: boolean;
    intelUploadEnabled: boolean;
    intelFailClosed: boolean;
    notificationsDefaultLocale: string | null;
    autoUpgrade: {
      enabled: boolean;
      dailyTime: string | null;
    };
    pause: {
      active: boolean;
      killChildren: boolean;
      killScope: string;
      killGraceMs: number;
    };
  };
  runtime: {
    paused: boolean;
    logPath: string;
    snapshotPath: string;
    snapshot: {
      exists: boolean;
      valid: boolean;
      savedAt: string | null;
    };
    modelAdapterReady: boolean;
    modelProvider: string | null;
    lastAction: string | null;
    lastActionAt: string | null;
    lastSignal: string | null;
    lastSignalDispatch: string | null;
  };
  hooks: {
    recent: Array<{ ts: string; hook: string; status: string; detail: string }>;
  };
  audit: {
    summary: DashboardSummary;
    recent: Array<Record<string, unknown>>;
  };
  dashboard: {
    latestAction: Record<string, unknown> | null;
    latestScans: {
      config: Record<string, unknown> | null;
      exposure: Record<string, unknown> | null;
    };
  };
};

type DashboardBootstrapData = {
  statusApiPath: string;
  actionApiPath: string;
  messages: DashboardMessages;
};

type DashboardAsset = {
  body: string;
  contentType: string;
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DASHBOARD_CSS_ASSET = "dashboard.css";
const DASHBOARD_JS_ASSET = "dashboard.js";
const DASHBOARD_ASSET_DIR_CANDIDATES = [
  path.resolve(__dirname, "..", "dashboard-assets"),
  path.resolve(__dirname, "..", "..", "dashboard-assets"),
];

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function serializeInlineJson(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function resolveDashboardAssetPath(assetName: string): string | null {
  if (!/^[a-z0-9.-]+$/i.test(assetName)) {
    return null;
  }
  for (const candidateDir of DASHBOARD_ASSET_DIR_CANDIDATES) {
    const candidatePath = path.join(candidateDir, assetName);
    if (existsSync(candidatePath)) {
      return candidatePath;
    }
  }
  return null;
}

function resolveAssetContentType(assetName: string): string {
  if (assetName.endsWith(".css")) {
    return "text/css; charset=utf-8";
  }
  if (assetName.endsWith(".js")) {
    return "application/javascript; charset=utf-8";
  }
  return "text/plain; charset=utf-8";
}

export function renderDashboardHtml(
  statusApiPath: string,
  actionApiPath: string,
  messages: DashboardMessages,
): string {
  const bootstrap: DashboardBootstrapData = {
    statusApiPath,
    actionApiPath,
    messages,
  };

  return `<!doctype html>
<html lang="${escapeHtml(messages.lang)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(messages.title)}</title>
    <link rel="stylesheet" href="/clawguard/assets/${DASHBOARD_CSS_ASSET}">
  </head>
  <body>
    <div id="clawguard-root"></div>
    <script id="clawguard-bootstrap" type="application/json">${serializeInlineJson(bootstrap)}</script>
    <script type="module" src="/clawguard/assets/${DASHBOARD_JS_ASSET}"></script>
  </body>
</html>`;
}

export function readDashboardAsset(assetName: string): DashboardAsset | null {
  const assetPath = resolveDashboardAssetPath(assetName);
  if (!assetPath) {
    return null;
  }

  return {
    body: readFileSync(assetPath, "utf8"),
    contentType: resolveAssetContentType(assetName),
  };
}

export function sendJson(
  res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body?: string) => void },
  statusCode: number,
  body: unknown,
): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body, null, 2));
}

export function sendHtml(
  res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body?: string) => void },
  statusCode: number,
  html: string,
): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(html);
}

export type { DashboardAsset, DashboardBootstrapData, DashboardStatus, DashboardSummary };
