import type { DashboardMessages } from "../i18n/dashboard.js";
import type { SupportedLocale } from "../i18n/types.js";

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

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderDashboardHtml(
  statusApiPath: string,
  actionApiPath: string,
  messages: DashboardMessages,
): string {
  const escapedApiPath = escapeHtml(statusApiPath);
  const escapedActionApiPath = escapeHtml(actionApiPath);
  const localeOptions: Array<{ value: SupportedLocale; label: string }> = [
    { value: "en-US", label: "English" },
    { value: "zh-CN", label: "简体中文" },
    { value: "ja-JP", label: "日本語" },
    { value: "ko-KR", label: "한국어" },
    { value: "fr-FR", label: "Français" },
    { value: "de-DE", label: "Deutsch" },
    { value: "es-ES", label: "Español" },
    { value: "ru-RU", label: "Русский" },
  ];
  const localeOptionHtml = localeOptions
    .map((option) => {
      const selected = option.value === messages.locale ? ' selected="selected"' : "";
      return `<option value="${escapeHtml(option.value)}"${selected}>${escapeHtml(option.label)}</option>`;
    })
    .join("");
  return `<!doctype html>
<html lang="${escapeHtml(messages.lang)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(messages.title)}</title>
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

      .page-shell {
        display: grid;
        grid-template-columns: 240px minmax(0, 1fr);
        gap: 18px;
        align-items: start;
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
        font-family: "SimHei", "Heiti SC", "Microsoft YaHei", "PingFang SC", sans-serif;
        font-size: clamp(2rem, 4vw, 3rem);
        line-height: 1.05;
        font-weight: 900;
        color: #000;
      }
      .subtitle {
        margin-top: 10px;
        color: var(--muted);
        max-width: 56rem;
      }

      .hero-description {
        margin-top: 12px;
        color: var(--muted);
        max-width: 42rem;
      }

      .hero-top {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
        gap: 18px;
      }

      .content-stack {
        display: grid;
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

      .stack {
        display: grid;
        gap: 12px;
      }

      .summary-card {
        padding: 14px;
        border-radius: 16px;
        border: 1px solid var(--line);
        background: rgba(255, 255, 255, 0.72);
      }

      .summary-card h3 {
        font-size: 1.05rem;
        margin-bottom: 8px;
      }

      .summary-card p {
        color: var(--muted);
      }

      details {
        border: 1px solid var(--line);
        border-radius: 16px;
        background: rgba(255, 255, 255, 0.58);
        padding: 12px 14px;
      }

      summary {
        cursor: pointer;
        font-weight: 600;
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

      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }

      .actions.vertical {
        flex-direction: column;
        align-items: stretch;
      }

      .actions.vertical button {
        width: 100%;
        justify-content: center;
      }

      .settings-form {
        display: grid;
        gap: 14px;
      }

      .field-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 14px;
      }

      .field {
        display: grid;
        gap: 8px;
      }

      .field label {
        font-weight: 600;
      }

      .field input,
      .field select {
        width: 100%;
        border: 1px solid var(--line);
        border-radius: 12px;
        padding: 10px 12px;
        font: inherit;
        background: rgba(255, 255, 255, 0.84);
        color: var(--ink);
      }

      .field small {
        color: var(--muted);
      }

      .field.checkbox {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 48px;
        padding: 10px 12px;
        border: 1px solid var(--line);
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.72);
      }

      .field.checkbox label {
        font-weight: 600;
      }

      .field.checkbox input {
        width: auto;
        margin: 0;
      }

      .sidebar {
        position: sticky;
        top: 24px;
      }

      .nav-list {
        display: grid;
        gap: 10px;
        margin-top: 14px;
      }

      .nav-button {
        width: 100%;
        justify-content: flex-start;
        text-align: left;
        border-radius: 14px;
        padding: 12px 14px;
        background: rgba(255, 255, 255, 0.72);
      }

      .nav-button.active {
        background: var(--accent);
        color: #f6fbf8;
        border-color: transparent;
      }

      .view {
        display: none;
      }

      .view.active {
        display: grid;
        gap: 18px;
      }

      .brand-meta {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin-top: 12px;
        padding: 8px 12px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.78);
        border: 1px solid var(--line);
        color: var(--muted);
        font-size: 0.92rem;
      }

      .hidden {
        display: none;
      }

      .locale-picker {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border: 1px solid var(--line);
        border-radius: 14px;
        background: rgba(255, 255, 255, 0.72);
        white-space: nowrap;
      }

      .locale-picker label {
        color: var(--muted);
        font-size: 0.9rem;
      }

      .locale-picker select {
        border: 0;
        background: transparent;
        font: inherit;
        color: var(--ink);
      }

      button {
        appearance: none;
        border: 1px solid var(--line);
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.8);
        color: var(--ink);
        padding: 10px 14px;
        font: inherit;
        cursor: pointer;
      }

      button.primary {
        background: var(--accent);
        color: #f6fbf8;
        border-color: transparent;
      }

      button:disabled {
        opacity: 0.6;
        cursor: wait;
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
        .hero-top { flex-direction: column; }
      }

      @media (max-width: 860px) {
        .page-shell {
          grid-template-columns: 1fr;
        }

        .sidebar {
          position: static;
        }
      }
    </style>
  </head>
  <body>
    <main>
      <section class="hero">
        <div class="hero-top">
          <div class="eyebrow">${escapeHtml(messages.heroEyebrow)}</div>
          <div class="locale-picker">
            <label for="locale-select">${escapeHtml(messages.language)}</label>
            <select id="locale-select">${localeOptionHtml}</select>
          </div>
        </div>
        <h1>${escapeHtml(messages.heroTitle)}</h1>
        <div class="brand-meta">${escapeHtml(messages.builtBy)} <strong>${escapeHtml(messages.heroSubtitle)}</strong></div>
        <p class="hero-description">${escapeHtml(messages.heroDescription)}</p>
        <div id="loading" class="loading">${escapeHtml(messages.loading)} <code>${escapedApiPath}</code>...</div>
        <div id="error" class="error"></div>
      </section>

      <section class="page-shell">
        <aside class="panel sidebar">
          <div class="eyebrow">${escapeHtml(messages.navigation)}</div>
          <div class="nav-list">
            <button class="nav-button active" data-view-target="overview">${escapeHtml(messages.navOverview)}</button>
            <button class="nav-button" data-view-target="commands">${escapeHtml(messages.navCommands)}</button>
            <button class="nav-button" data-view-target="settings">${escapeHtml(messages.navSettings)}</button>
          </div>
        </aside>

        <div class="content-stack">
          <section id="view-overview" class="view active">
            <section class="grid">
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.runtime)}</div>
                <div id="runtime-badge" class="badge warn">${escapeHtml(messages.waiting)}</div>
                <dl id="runtime-meta" class="meta"></dl>
              </article>
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.config)}</div>
                <div id="config-badge" class="badge warn">${escapeHtml(messages.waiting)}</div>
                <dl id="config-meta" class="meta"></dl>
              </article>
            </section>

            <section class="panel">
              <div class="eyebrow">${escapeHtml(messages.auditSummary)}</div>
              <div id="stats" class="stats"></div>
            </section>
          </section>

          <section id="view-commands" class="view">
            <section class="grid">
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.actions)}</div>
                <div class="actions vertical">
                  <button id="refresh-btn" class="primary">${escapeHtml(messages.refresh)}</button>
                  <button id="pause-btn">${escapeHtml(messages.pauseAction)}</button>
                  <button id="resume-btn">${escapeHtml(messages.resumeAction)}</button>
                  <button id="config-scan-btn">${escapeHtml(messages.configScanAction)}</button>
                  <button id="exposure-scan-btn">${escapeHtml(messages.exposureScanAction)}</button>
                  <button id="toggle-diagnostics-btn">${escapeHtml(messages.showDiagnostics)}</button>
                </div>
                <div id="action-state" class="loading" style="margin-top:12px;">${escapeHtml(messages.idle)}</div>
              </article>
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.latestAction)}</div>
                <div id="latest-action-summary" class="stack">
                  <div class="summary-card"><p>${escapeHtml(messages.noActionYet)}</p></div>
                </div>
                <details style="margin-top: 12px;">
                  <summary>${escapeHtml(messages.details)}</summary>
                  <pre id="latest-action-json">null</pre>
                </details>
              </article>
            </section>

            <section id="diagnostics-section" class="grid hidden">
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.diagnostics)} · ${escapeHtml(messages.recentHooks)}</div>
                <pre id="hooks-json">[]</pre>
              </article>
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.diagnostics)} · ${escapeHtml(messages.recentAuditLines)}</div>
                <pre id="audit-json">[]</pre>
              </article>
            </section>
          </section>

          <section id="view-settings" class="view">
            <section class="grid">
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.latestScans)} · ${escapeHtml(messages.configScan)}</div>
                <form id="settings-form" class="settings-form" style="margin-bottom: 16px;">
                  <div class="field-grid">
                    <div class="field checkbox">
                      <input id="settings-enabled" type="checkbox">
                      <label for="settings-enabled">${escapeHtml(messages.enabled)}</label>
                    </div>
                    <div class="field">
                      <label for="settings-mode">${escapeHtml(messages.mode)}</label>
                      <select id="settings-mode">
                        <option value="enforce">enforce</option>
                        <option value="audit">audit</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="settings-default-locale">${escapeHtml(messages.language)}</label>
                      <input id="settings-default-locale" type="text" placeholder="zh-CN / en-US">
                      <small>${escapeHtml(messages.plugin)}</small>
                    </div>
                    <div class="field">
                      <label for="settings-auto-upgrade-time">Auto Upgrade Time</label>
                      <input id="settings-auto-upgrade-time" type="text" placeholder="03:30">
                    </div>
                    <div class="field">
                      <label for="settings-kill-scope">Pause Kill Scope</label>
                      <select id="settings-kill-scope">
                        <option value="managed">managed</option>
                        <option value="descendants">descendants</option>
                      </select>
                    </div>
                    <div class="field">
                      <label for="settings-kill-grace">Pause Kill Grace Ms</label>
                      <input id="settings-kill-grace" type="number" min="0" max="60000" step="100">
                    </div>
                  </div>
                  <div class="field-grid">
                    <div class="field checkbox">
                      <input id="settings-install-interception" type="checkbox">
                      <label for="settings-install-interception">${escapeHtml(messages.installInterception)}</label>
                    </div>
                    <div class="field checkbox">
                      <input id="settings-intel-upload" type="checkbox">
                      <label for="settings-intel-upload">${escapeHtml(messages.intelUpload)}</label>
                    </div>
                    <div class="field checkbox">
                      <input id="settings-intel-fail-closed" type="checkbox">
                      <label for="settings-intel-fail-closed">${escapeHtml(messages.failClosed)}</label>
                    </div>
                    <div class="field checkbox">
                      <input id="settings-auto-upgrade-enabled" type="checkbox">
                      <label for="settings-auto-upgrade-enabled">Auto Upgrade</label>
                    </div>
                    <div class="field checkbox">
                      <input id="settings-pause-active" type="checkbox">
                      <label for="settings-pause-active">${escapeHtml(messages.paused)}</label>
                    </div>
                    <div class="field checkbox">
                      <input id="settings-kill-children" type="checkbox">
                      <label for="settings-kill-children">Pause Kill Children</label>
                    </div>
                  </div>
                  <div class="actions">
                    <button id="save-settings-btn" type="submit" class="primary">Save settings</button>
                  </div>
                </form>
                <div id="config-scan-summary" class="stack">
                  <div class="summary-card"><p>${escapeHtml(messages.noScanYet)}</p></div>
                </div>
                <details style="margin-top: 12px;">
                  <summary>${escapeHtml(messages.details)}</summary>
                  <pre id="config-scan-json">${escapeHtml(messages.noScanYet)}</pre>
                </details>
              </article>
              <article class="panel">
                <div class="eyebrow">${escapeHtml(messages.latestScans)} · ${escapeHtml(messages.exposureScan)}</div>
                <div id="exposure-scan-summary" class="stack">
                  <div class="summary-card"><p>${escapeHtml(messages.noScanYet)}</p></div>
                </div>
                <details style="margin-top: 12px;">
                  <summary>${escapeHtml(messages.details)}</summary>
                  <pre id="exposure-scan-json">${escapeHtml(messages.noScanYet)}</pre>
                </details>
              </article>
            </section>
          </section>
        </div>
      </section>
    </main>

    <script>
      const statusApiPath = ${JSON.stringify(statusApiPath)};
      const actionApiPath = ${JSON.stringify(actionApiPath)};
      const messages = ${JSON.stringify(messages)};
      let diagnosticsVisible = false;

      function switchView(viewName) {
        for (const view of document.querySelectorAll(".view")) {
          view.classList.toggle("active", view.id === "view-" + viewName);
        }
        for (const button of document.querySelectorAll(".nav-button")) {
          button.classList.toggle("active", button.dataset.viewTarget === viewName);
        }
      }

      function setActionState(text, isError) {
        const node = document.getElementById("action-state");
        node.textContent = text;
        node.className = isError ? "error" : "loading";
        node.style.display = "block";
      }

      function setMeta(target, entries) {
        target.innerHTML = entries.map(([label, value]) =>
          "<dt>" + label + "</dt><dd>" + String(value) + "</dd>"
        ).join("");
      }

      function setStats(target, stats) {
        const items = [
          [messages.blocked, stats.blocked],
          [messages.warned, stats.warned],
          [messages.observed, stats.observed],
          [messages.uploaded, stats.uploaded],
          [messages.totalLines, stats.total],
        ];
        target.innerHTML = items.map(([label, value]) =>
          '<div class="stat"><div class="eyebrow">' + label + '</div><h2>' + String(value) + '</h2></div>'
        ).join("");
      }

      function setBadge(target, ok, text) {
        target.className = "badge " + (ok ? "ok" : "warn");
        target.textContent = text;
      }

      function bindSettingsForm(data) {
        document.getElementById("settings-enabled").checked = Boolean(data.config.enabled);
        document.getElementById("settings-mode").value = String(data.config.mode || "enforce");
        document.getElementById("settings-default-locale").value = data.config.notificationsDefaultLocale || "";
        document.getElementById("settings-install-interception").checked = Boolean(data.config.installInterception);
        document.getElementById("settings-intel-upload").checked = Boolean(data.config.intelUploadEnabled);
        document.getElementById("settings-intel-fail-closed").checked = Boolean(data.config.intelFailClosed);
        document.getElementById("settings-auto-upgrade-enabled").checked = Boolean(data.config.autoUpgrade.enabled);
        document.getElementById("settings-auto-upgrade-time").value = data.config.autoUpgrade.dailyTime || "";
        document.getElementById("settings-pause-active").checked = Boolean(data.config.pause.active);
        document.getElementById("settings-kill-children").checked = Boolean(data.config.pause.killChildren);
        document.getElementById("settings-kill-scope").value = String(data.config.pause.killScope || "managed");
        document.getElementById("settings-kill-grace").value = String(data.config.pause.killGraceMs ?? 3000);
      }

      function collectSettingsPayload() {
        return {
          enabled: document.getElementById("settings-enabled").checked,
          mode: document.getElementById("settings-mode").value,
          notifications: {
            defaultLocale: document.getElementById("settings-default-locale").value.trim(),
          },
          intercept: {
            installOperations: document.getElementById("settings-install-interception").checked,
          },
          intel: {
            uploadEnabled: document.getElementById("settings-intel-upload").checked,
            failClosed: document.getElementById("settings-intel-fail-closed").checked,
          },
          autoUpgrade: {
            enabled: document.getElementById("settings-auto-upgrade-enabled").checked,
            dailyTime: document.getElementById("settings-auto-upgrade-time").value.trim(),
          },
          pause: {
            active: document.getElementById("settings-pause-active").checked,
            killChildren: document.getElementById("settings-kill-children").checked,
            killScope: document.getElementById("settings-kill-scope").value,
            killGraceMs: Number(document.getElementById("settings-kill-grace").value || "0"),
          },
        };
      }

      function renderSummaryCards(target, cards) {
        target.innerHTML = cards.map((card) => {
          const rows = card.rows.map(([label, value]) =>
            "<dt>" + label + "</dt><dd>" + String(value) + "</dd>"
          ).join("");
          return '<div class="summary-card"><h3>' + card.title + '</h3><dl class="meta">' + rows + '</dl></div>';
        }).join("");
      }

      function summarizeLatestAction(action) {
        if (!action) {
          return [{ title: messages.summary, rows: [[messages.status, messages.idle]] }];
        }
        const result = action.result && typeof action.result === "object" ? action.result : {};
        const ok = result.ok === false ? messages.failed : messages.ok;
        return [{
          title: messages.summary,
          rows: [
            [messages.actionKind, action.kind || messages.none],
            [messages.timestamp, action.at || messages.none],
            [messages.status, ok],
          ],
        }];
      }

      function summarizeScan(scan, fallbackTitle) {
        if (!scan || typeof scan !== "object") {
          return [{ title: fallbackTitle, rows: [[messages.status, messages.noScanYet]] }];
        }
        const count = typeof scan.count === "number"
          ? scan.count
          : Array.isArray(scan.findings)
            ? scan.findings.length
            : typeof scan.summary === "object" && scan.summary && typeof scan.summary.total === "number"
              ? scan.summary.total
              : messages.none;
        const status = typeof scan.ok === "boolean" ? (scan.ok ? messages.ok : messages.failed) : messages.ok;
        return [{
          title: fallbackTitle,
          rows: [
            [messages.status, status],
            [messages.count, count],
          ],
        }];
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
            data.runtime.paused ? messages.paused : messages.active
          );
          setBadge(
            document.getElementById("config-badge"),
            data.config.enabled,
            data.config.enabled ? messages.enabled : messages.disabled
          );

          setMeta(document.getElementById("runtime-meta"), [
            [messages.generated, data.generatedAt],
            [messages.modelAdapter, data.runtime.modelAdapterReady ? messages.ready : messages.unavailable],
            [messages.modelProvider, data.runtime.modelProvider || messages.none],
            [messages.logPath, data.runtime.logPath],
            [messages.snapshotPath, data.runtime.snapshotPath],
            [messages.snapshotValid, data.runtime.snapshot.valid ? messages.yes : messages.no],
            [messages.lastAction, data.runtime.lastAction || messages.none],
            [messages.lastSignal, data.runtime.lastSignal || messages.none],
          ]);

          setMeta(document.getElementById("config-meta"), [
            [messages.mode, data.config.mode],
            [messages.installInterception, data.config.installInterception ? messages.yes : messages.no],
            [messages.intelUpload, data.config.intelUploadEnabled ? messages.yes : messages.no],
            [messages.failClosed, data.config.intelFailClosed ? messages.yes : messages.no],
            [messages.plugin, data.pluginName + (data.version ? " v" + data.version : "")],
          ]);
          bindSettingsForm(data);

          setStats(document.getElementById("stats"), data.audit.summary);
          document.getElementById("hooks-json").textContent = JSON.stringify(data.hooks.recent, null, 2);
          document.getElementById("audit-json").textContent = JSON.stringify(data.audit.recent, null, 2);
          document.getElementById("latest-action-json").textContent = data.dashboard.latestAction
            ? JSON.stringify(data.dashboard.latestAction, null, 2)
            : messages.noActionYet;
          renderSummaryCards(
            document.getElementById("latest-action-summary"),
            summarizeLatestAction(data.dashboard.latestAction),
          );
          document.getElementById("config-scan-json").textContent = data.dashboard.latestScans.config
            ? JSON.stringify(data.dashboard.latestScans.config, null, 2)
            : messages.noScanYet;
          renderSummaryCards(
            document.getElementById("config-scan-summary"),
            summarizeScan(data.dashboard.latestScans.config, messages.configScan),
          );
          document.getElementById("exposure-scan-json").textContent = data.dashboard.latestScans.exposure
            ? JSON.stringify(data.dashboard.latestScans.exposure, null, 2)
            : messages.noScanYet;
          renderSummaryCards(
            document.getElementById("exposure-scan-summary"),
            summarizeScan(data.dashboard.latestScans.exposure, messages.exposureScan),
          );
        } catch (err) {
          loading.style.display = "none";
          error.style.display = "block";
          error.textContent = messages.loadError + " " + String(err);
        }
      }

      async function invokeAction(action) {
        const buttons = Array.from(document.querySelectorAll("button"));
        for (const button of buttons) button.disabled = true;
        setActionState(messages.running, false);
        try {
          const response = await fetch(actionApiPath + "/" + encodeURIComponent(action), {
            method: "POST",
            headers: { "Accept": "application/json" },
            credentials: "same-origin",
          });
          const payload = await response.json();
          if (!response.ok) {
            throw new Error(JSON.stringify(payload));
          }
          setActionState(messages.idle, false);
          await load();
        } catch (err) {
          setActionState(messages.requestFailed + " " + String(err), true);
        } finally {
          for (const button of buttons) button.disabled = false;
        }
      }

      async function saveSettings() {
        const buttons = Array.from(document.querySelectorAll("button"));
        for (const button of buttons) button.disabled = true;
        setActionState("Saving settings...", false);
        try {
          const response = await fetch(actionApiPath + "/settings", {
            method: "POST",
            headers: {
              "Accept": "application/json",
              "Content-Type": "application/json",
            },
            credentials: "same-origin",
            body: JSON.stringify(collectSettingsPayload()),
          });
          const payload = await response.json();
          if (!response.ok) {
            throw new Error(JSON.stringify(payload));
          }
          setActionState("Settings saved", false);
          await load();
        } catch (err) {
          setActionState(messages.requestFailed + " " + String(err), true);
        } finally {
          for (const button of buttons) button.disabled = false;
        }
      }

      document.getElementById("refresh-btn").addEventListener("click", () => load());
      document.getElementById("pause-btn").addEventListener("click", () => invokeAction("pause"));
      document.getElementById("resume-btn").addEventListener("click", () => invokeAction("resume"));
      document.getElementById("config-scan-btn").addEventListener("click", () => invokeAction("config-scan"));
      document.getElementById("exposure-scan-btn").addEventListener("click", () => invokeAction("exposure-scan"));
      document.getElementById("toggle-diagnostics-btn").addEventListener("click", () => {
        diagnosticsVisible = !diagnosticsVisible;
        const section = document.getElementById("diagnostics-section");
        const button = document.getElementById("toggle-diagnostics-btn");
        section.classList.toggle("hidden", !diagnosticsVisible);
        button.textContent = diagnosticsVisible ? messages.hideDiagnostics : messages.showDiagnostics;
      });
      for (const button of document.querySelectorAll(".nav-button")) {
        button.addEventListener("click", () => switchView(button.dataset.viewTarget || "overview"));
      }
      document.getElementById("settings-form").addEventListener("submit", (event) => {
        event.preventDefault();
        void saveSettings();
      });
      document.getElementById("locale-select").addEventListener("change", (event) => {
        const value = event.target && event.target.value ? String(event.target.value) : messages.locale;
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.set("lang", value);
        window.location.href = nextUrl.toString();
      });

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
