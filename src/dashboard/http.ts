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
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderBadgeClass(value: boolean): string {
  return value ? "ok" : "warn";
}

function renderBool(value: boolean): string {
  return value ? "Yes" : "No";
}

export function renderDashboardHtml(statusApiPath: string): string {
  const escapedApiPath = escapeHtml(statusApiPath);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Claw Guard</title>
    <style>
      :root {
        color-scheme: light;
        --bg: #f3efe4;
        --panel: rgba(255, 252, 245, 0.92);
        --ink: #1b1f18;
        --muted: #5c6258;
        --line: rgba(27, 31, 24, 0.12);
        --accent: #0d6b57;
        --accent-soft: rgba(13, 107, 87, 0.12);
        --warn: #8c4a17;
        --warn-soft: rgba(140, 74, 23, 0.12);
      }

      * { box-sizing: border-box; }
      body {
        margin: 0;
        font-family: "IBM Plex Sans", "Avenir Next", sans-serif;
        color: var(--ink);
        background:
          radial-gradient(circle at top left, rgba(13, 107, 87, 0.18), transparent 28rem),
          radial-gradient(circle at top right, rgba(140, 74, 23, 0.14), transparent 24rem),
          linear-gradient(180deg, #f9f3e7 0%, var(--bg) 100%);
      }

      main {
        max-width: 1100px;
        margin: 0 auto;
        padding: 24px;
      }

      .hero, .panel {
        background: var(--panel);
        backdrop-filter: blur(12px);
        border: 1px solid var(--line);
        border-radius: 20px;
        box-shadow: 0 18px 40px rgba(27, 31, 24, 0.08);
      }

      .hero {
        padding: 24px;
        margin-bottom: 18px;
      }

      h1, h2, h3, p { margin: 0; }
      h1 {
        font-family: "IBM Plex Serif", "Georgia", serif;
        font-size: clamp(2rem, 4vw, 3rem);
        line-height: 1.05;
      }
      .subtitle {
        margin-top: 10px;
        color: var(--muted);
        max-width: 56rem;
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
        gap: 18px;
      }

      .panel { padding: 18px; }
      .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
      .stat {
        padding: 14px;
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.7);
        border: 1px solid var(--line);
      }

      .eyebrow {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-size: 0.8rem;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--muted);
        margin-bottom: 12px;
      }

      .badge {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 6px 10px;
        border-radius: 999px;
        font-size: 0.84rem;
        border: 1px solid var(--line);
      }

      .badge.ok {
        background: var(--accent-soft);
        color: var(--accent);
      }

      .badge.warn {
        background: var(--warn-soft);
        color: var(--warn);
      }

      dl.meta {
        display: grid;
        grid-template-columns: max-content 1fr;
        gap: 8px 12px;
        margin-top: 14px;
      }

      dl.meta dt { color: var(--muted); }
      dl.meta dd { margin: 0; word-break: break-word; }

      pre {
        margin: 0;
        padding: 14px;
        overflow: auto;
        font-size: 0.88rem;
        line-height: 1.45;
        background: #171b17;
        color: #ecf3e8;
        border-radius: 16px;
      }

      .loading, .error {
        padding: 14px;
        border-radius: 14px;
        margin-top: 14px;
      }

      .loading {
        background: rgba(255, 255, 255, 0.7);
        border: 1px dashed var(--line);
        color: var(--muted);
      }

      .error {
        display: none;
        background: var(--warn-soft);
        color: var(--warn);
        border: 1px solid rgba(140, 74, 23, 0.24);
      }

      @media (max-width: 640px) {
        main { padding: 14px; }
        .hero, .panel { border-radius: 16px; }
      }
    </style>
  </head>
  <body>
    <main>
      <section class="hero">
        <div class="eyebrow">Claw Guard dashboard prototype</div>
        <h1>Security state inside the same OpenClaw gateway.</h1>
        <p class="subtitle">
          This page is served by the plugin itself through <code>api.registerHttpRoute()</code>.
          It is not injected into the built-in dashboard shell.
        </p>
        <div id="loading" class="loading">Loading status from <code>${escapedApiPath}</code>...</div>
        <div id="error" class="error"></div>
      </section>

      <section class="grid">
        <article class="panel">
          <div class="eyebrow">Runtime</div>
          <div id="runtime-badge" class="badge warn">Waiting for data</div>
          <dl id="runtime-meta" class="meta"></dl>
        </article>
        <article class="panel">
          <div class="eyebrow">Config</div>
          <div id="config-badge" class="badge warn">Waiting for data</div>
          <dl id="config-meta" class="meta"></dl>
        </article>
      </section>

      <section class="panel" style="margin-top: 18px;">
        <div class="eyebrow">Audit summary</div>
        <div id="stats" class="stats"></div>
      </section>

      <section class="grid" style="margin-top: 18px;">
        <article class="panel">
          <div class="eyebrow">Recent hooks</div>
          <pre id="hooks-json">[]</pre>
        </article>
        <article class="panel">
          <div class="eyebrow">Recent audit lines</div>
          <pre id="audit-json">[]</pre>
        </article>
      </section>
    </main>

    <script>
      const statusApiPath = ${JSON.stringify(statusApiPath)};

      function setMeta(target, entries) {
        target.innerHTML = entries.map(([label, value]) =>
          "<dt>" + label + "</dt><dd>" + String(value) + "</dd>"
        ).join("");
      }

      function setStats(target, stats) {
        const items = [
          ["Blocked", stats.blocked],
          ["Warned", stats.warned],
          ["Observed", stats.observed],
          ["Uploaded", stats.uploaded],
          ["Total lines", stats.total],
        ];
        target.innerHTML = items.map(([label, value]) =>
          '<div class="stat"><div class="eyebrow">' + label + '</div><h2>' + String(value) + '</h2></div>'
        ).join("");
      }

      function setBadge(target, ok, text) {
        target.className = "badge " + (ok ? "ok" : "warn");
        target.textContent = text;
      }

      async function load() {
        const loading = document.getElementById("loading");
        const error = document.getElementById("error");
        try {
          const response = await fetch(statusApiPath, {
            headers: { "Accept": "application/json" },
            credentials: "same-origin",
          });
          if (!response.ok) {
            throw new Error("HTTP " + response.status);
          }
          const data = await response.json();
          loading.style.display = "none";

          setBadge(
            document.getElementById("runtime-badge"),
            !data.runtime.paused,
            data.runtime.paused ? "Paused" : "Active"
          );
          setBadge(
            document.getElementById("config-badge"),
            data.config.enabled,
            data.config.enabled ? "Enabled" : "Disabled"
          );

          setMeta(document.getElementById("runtime-meta"), [
            ["Generated", data.generatedAt],
            ["Model adapter", data.runtime.modelAdapterReady ? "ready" : "unavailable"],
            ["Model provider", data.runtime.modelProvider || "none"],
            ["Log path", data.runtime.logPath],
            ["Snapshot path", data.runtime.snapshotPath],
            ["Snapshot valid", data.runtime.snapshot.valid ? "yes" : "no"],
            ["Last action", data.runtime.lastAction || "none"],
            ["Last signal", data.runtime.lastSignal || "none"],
          ]);

          setMeta(document.getElementById("config-meta"), [
            ["Mode", data.config.mode],
            ["Install interception", ${JSON.stringify(renderBool(true))}.replace("Yes", data.config.installInterception ? "Yes" : "No")],
            ["Intel upload", data.config.intelUploadEnabled ? "Yes" : "No"],
            ["Fail closed", data.config.intelFailClosed ? "Yes" : "No"],
            ["Plugin", data.pluginName + (data.version ? " v" + data.version : "")],
          ]);

          setStats(document.getElementById("stats"), data.audit.summary);
          document.getElementById("hooks-json").textContent = JSON.stringify(data.hooks.recent, null, 2);
          document.getElementById("audit-json").textContent = JSON.stringify(data.audit.recent, null, 2);
        } catch (err) {
          loading.style.display = "none";
          error.style.display = "block";
          error.textContent = "Failed to load Claw Guard status: " + String(err);
        }
      }

      load();
    </script>
  </body>
</html>`;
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

export type { DashboardStatus, DashboardSummary };
