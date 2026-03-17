import { useEffect, useState } from "preact/hooks";
import type { DashboardBootstrapData, DashboardStatus } from "../dashboard/http.js";
import type { SupportedLocale } from "../i18n/types.js";
import { bindSettingsFormFromStatus, collectSettingsPayload, createSettingsForm, formatJson, summarizeLatestAction, summarizeScan } from "./format.js";
import type {
  DashboardActionState,
  DashboardAppProps,
  DashboardSettingsForm,
  DashboardToggleField,
  DashboardView,
} from "./types.js";
import { CommandsView } from "./components/CommandsView.js";
import { OverviewView } from "./components/OverviewView.js";
import { SettingsView } from "./components/SettingsView.js";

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

async function readJsonResponse(response: Response): Promise<unknown> {
  return response.json();
}

export function App(props: DashboardAppProps) {
  const { bootstrap } = props;
  const fetchImpl = props.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const navigate =
    props.navigate ??
    ((nextUrl: string) => {
      window.location.href = nextUrl;
    });

  const messages = bootstrap.messages;
  const [view, setView] = useState<DashboardView>("overview");
  const [status, setStatus] = useState<DashboardStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [diagnosticsVisible, setDiagnosticsVisible] = useState(false);
  const [settings, setSettings] = useState<DashboardSettingsForm>(createSettingsForm());
  const [actionState, setActionState] = useState<DashboardActionState>({
    kind: "idle",
    text: messages.idle,
  });
  const [actionPending, setActionPending] = useState(false);

  async function loadStatus() {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetchImpl(bootstrap.statusApiPath, {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const payload = (await readJsonResponse(response)) as DashboardStatus;
      setStatus(payload);
      setSettings(bindSettingsFormFromStatus(payload));
    } catch (error) {
      setLoadError(`${messages.loadError} ${String(error)}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
  }, []);

  async function invokeAction(action: string) {
    setActionPending(true);
    setActionState({ kind: "running", text: messages.running });
    try {
      const response = await fetchImpl(`${bootstrap.actionApiPath}/${encodeURIComponent(action)}`, {
        method: "POST",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      const payload = await readJsonResponse(response);
      if (!response.ok) {
        throw new Error(JSON.stringify(payload));
      }
      setActionState({ kind: "success", text: messages.idle });
      await loadStatus();
    } catch (error) {
      setActionState({ kind: "error", text: `${messages.requestFailed} ${String(error)}` });
    } finally {
      setActionPending(false);
    }
  }

  async function saveSettings(event: Event) {
    event.preventDefault();
    setActionPending(true);
    setActionState({ kind: "running", text: messages.savingSettings });
    try {
      const response = await fetchImpl(`${bootstrap.actionApiPath}/settings`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify(collectSettingsPayload(settings)),
      });
      const payload = await readJsonResponse(response);
      if (!response.ok) {
        throw new Error(JSON.stringify(payload));
      }
      setActionState({ kind: "success", text: messages.settingsSaved });
      await loadStatus();
    } catch (error) {
      setActionState({ kind: "error", text: `${messages.requestFailed} ${String(error)}` });
    } finally {
      setActionPending(false);
    }
  }

  function updateToggle(field: DashboardToggleField) {
    setSettings((current) => ({ ...current, [field]: !current[field] }));
  }

  function updateField(field: keyof DashboardSettingsForm, value: string) {
    setSettings((current) => ({ ...current, [field]: value }));
  }

  function handleLocaleChange(locale: string) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("lang", locale);
    navigate(nextUrl.toString());
  }

  const latestActionCards = summarizeLatestAction(status?.dashboard.latestAction ?? null, messages);
  const configScanCards = summarizeScan(status?.dashboard.latestScans.config ?? null, messages.configScan, messages);
  const exposureScanCards = summarizeScan(
    status?.dashboard.latestScans.exposure ?? null,
    messages.exposureScan,
    messages,
  );

  return (
    <main>
      <section class="hero">
        <div class="hero-top">
          <div class="eyebrow">{messages.heroEyebrow}</div>
          <div class="locale-picker">
            <label for="locale-select">{messages.language}</label>
            <select
              id="locale-select"
              value={messages.locale}
              onChange={(event) => handleLocaleChange((event.currentTarget as HTMLSelectElement).value)}
            >
              {localeOptions.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <h1>{messages.heroTitle}</h1>
        <div class="brand-meta">
          {messages.builtBy} <strong>{messages.heroSubtitle}</strong>
        </div>
        <p class="hero-description">{messages.heroDescription}</p>
        {loading ? (
          <div class="loading">
            {messages.loading} <code>{bootstrap.statusApiPath}</code>...
          </div>
        ) : null}
        {loadError ? <div class="error inline-block">{loadError}</div> : null}
      </section>

      <section class="page-shell">
        <aside class="panel sidebar">
          <div class="eyebrow">{messages.navigation}</div>
          <div class="nav-list">
            <button type="button" class={`nav-button${view === "overview" ? " active" : ""}`} onClick={() => setView("overview")}>
              {messages.navOverview}
            </button>
            <button type="button" class={`nav-button${view === "commands" ? " active" : ""}`} onClick={() => setView("commands")}>
              {messages.navCommands}
            </button>
            <button type="button" class={`nav-button${view === "settings" ? " active" : ""}`} onClick={() => setView("settings")}>
              {messages.navSettings}
            </button>
          </div>
        </aside>

        <div class="content-stack">
          {view === "overview" ? <OverviewView messages={messages} status={status} /> : null}
          {view === "commands" ? (
            <CommandsView
              messages={messages}
              actionState={actionState}
              latestActionCards={latestActionCards}
              latestActionJson={formatJson(status?.dashboard.latestAction ?? null, messages.noActionYet)}
              diagnosticsVisible={diagnosticsVisible}
              hooksJson={formatJson(status?.hooks.recent ?? [], "[]")}
              auditJson={formatJson(status?.audit.recent ?? [], "[]")}
              disabled={actionPending}
              onRefresh={() => {
                void loadStatus();
              }}
              onAction={(action) => {
                void invokeAction(action);
              }}
              onToggleDiagnostics={() => setDiagnosticsVisible((current) => !current)}
            />
          ) : null}
          {view === "settings" ? (
            <SettingsView
              messages={messages}
              settings={settings}
              disabled={actionPending}
              configScanCards={configScanCards}
              configScanJson={formatJson(status?.dashboard.latestScans.config ?? null, messages.noScanYet)}
              exposureScanCards={exposureScanCards}
              exposureScanJson={formatJson(status?.dashboard.latestScans.exposure ?? null, messages.noScanYet)}
              onSubmit={(event) => {
                void saveSettings(event);
              }}
              onToggle={updateToggle}
              onChange={updateField}
            />
          ) : null}
        </div>
      </section>
    </main>
  );
}

export function readBootstrapData(doc: Document): DashboardBootstrapData {
  const node = doc.getElementById("clawguard-bootstrap");
  if (!node?.textContent) {
    throw new Error("missing dashboard bootstrap payload");
  }
  return JSON.parse(node.textContent) as DashboardBootstrapData;
}
