import type { DashboardMessages } from "../../i18n/dashboard.js";
import { SUPPORTED_LOCALES, type SupportedLocale } from "../../i18n/types.js";
import type { DashboardSettingsForm, DashboardToggleField } from "../types.js";
import { SummaryCards } from "./SummaryCards.js";

const localeLabels: Record<SupportedLocale, string> = {
  "en-US": "English",
  "zh-CN": "简体中文",
  "ja-JP": "日本語",
  "ko-KR": "한국어",
  "fr-FR": "Français",
  "de-DE": "Deutsch",
  "es-ES": "Español",
  "ru-RU": "Русский",
};

export function SettingsView(props: {
  messages: DashboardMessages;
  settings: DashboardSettingsForm;
  disabled: boolean;
  configScanCards: Array<{ title: string; rows: Array<[string, string | number]> }>;
  configScanJson: string;
  exposureScanCards: Array<{ title: string; rows: Array<[string, string | number]> }>;
  exposureScanJson: string;
  onSubmit: (event: Event) => void;
  onToggle: (field: DashboardToggleField) => void;
  onChange: (field: keyof DashboardSettingsForm, value: string) => void;
}) {
  const { messages, settings } = props;

  return (
    <section id="view-settings" class="view active">
      <section class="grid">
        <article class="panel">
          <div class="eyebrow">
            {messages.latestScans} · {messages.configScan}
          </div>
          <form class="settings-form" style="margin-bottom: 16px;" onSubmit={props.onSubmit}>
            <div class="field-grid">
              <div class="field checkbox">
                <input
                  id="settings-enabled"
                  type="checkbox"
                  checked={settings.enabled}
                  onInput={() => props.onToggle("enabled")}
                />
                <label for="settings-enabled">{messages.enabled}</label>
              </div>
              <div class="field">
                <label for="settings-mode">{messages.mode}</label>
                <select
                  id="settings-mode"
                  value={settings.mode}
                  onChange={(event) => props.onChange("mode", (event.currentTarget as HTMLSelectElement).value)}
                >
                  <option value="enforce">enforce</option>
                  <option value="standard">standard</option>
                  <option value="ignore">ignore</option>
                </select>
              </div>
              <div class="field">
                <label for="settings-default-locale">{messages.language}</label>
                <select
                  id="settings-default-locale"
                  value={settings.defaultLocale}
                  onChange={(event) => props.onChange("defaultLocale", (event.currentTarget as HTMLSelectElement).value)}
                >
                  <option value="">Auto</option>
                  {SUPPORTED_LOCALES.map((locale) => (
                    <option value={locale} key={locale}>
                      {`${localeLabels[locale]} (${locale})`}
                    </option>
                  ))}
                </select>
                <small>{messages.plugin}</small>
              </div>
              <div class="field">
                <label for="settings-auto-upgrade-time">{messages.autoUpgradeTime}</label>
                <input
                  id="settings-auto-upgrade-time"
                  type="text"
                  value={settings.autoUpgradeTime}
                  placeholder="03:30"
                  onInput={(event) =>
                    props.onChange("autoUpgradeTime", (event.currentTarget as HTMLInputElement).value)
                  }
                />
              </div>
              <div class="field">
                <label for="settings-kill-scope">{messages.pauseKillScope}</label>
                <select
                  id="settings-kill-scope"
                  value={settings.killScope}
                  onChange={(event) => props.onChange("killScope", (event.currentTarget as HTMLSelectElement).value)}
                >
                  <option value="managed">managed</option>
                  <option value="descendants">descendants</option>
                </select>
              </div>
              <div class="field">
                <label for="settings-kill-grace">{messages.pauseKillGraceMs}</label>
                <input
                  id="settings-kill-grace"
                  type="number"
                  min="0"
                  max="60000"
                  step="100"
                  value={settings.killGraceMs}
                  onInput={(event) => props.onChange("killGraceMs", (event.currentTarget as HTMLInputElement).value)}
                />
              </div>
            </div>
            <div class="field-grid">
              <div class="field checkbox">
                <input
                  id="settings-install-interception"
                  type="checkbox"
                  checked={settings.installInterception}
                  onInput={() => props.onToggle("installInterception")}
                />
                <label for="settings-install-interception">{messages.installInterception}</label>
              </div>
              <div class="field checkbox">
                <input
                  id="settings-intel-upload"
                  type="checkbox"
                  checked={settings.intelUploadEnabled}
                  onInput={() => props.onToggle("intelUploadEnabled")}
                />
                <label for="settings-intel-upload">{messages.intelUpload}</label>
              </div>
              <div class="field checkbox">
                <input
                  id="settings-intel-fail-closed"
                  type="checkbox"
                  checked={settings.intelFailClosed}
                  onInput={() => props.onToggle("intelFailClosed")}
                />
                <label for="settings-intel-fail-closed">{messages.failClosed}</label>
              </div>
              <div class="field checkbox">
                <input
                  id="settings-auto-upgrade-enabled"
                  type="checkbox"
                  checked={settings.autoUpgradeEnabled}
                  onInput={() => props.onToggle("autoUpgradeEnabled")}
                />
                <label for="settings-auto-upgrade-enabled">{messages.autoUpgrade}</label>
              </div>
              <div class="field checkbox">
                <input
                  id="settings-pause-active"
                  type="checkbox"
                  checked={settings.pauseActive}
                  onInput={() => props.onToggle("pauseActive")}
                />
                <label for="settings-pause-active">{messages.paused}</label>
              </div>
              <div class="field checkbox">
                <input
                  id="settings-kill-children"
                  type="checkbox"
                  checked={settings.killChildren}
                  onInput={() => props.onToggle("killChildren")}
                />
                <label for="settings-kill-children">{messages.pauseKillChildren}</label>
              </div>
            </div>
            <div class="actions">
              <button type="submit" class="primary" disabled={props.disabled}>
                {messages.saveSettings}
              </button>
            </div>
          </form>
          <SummaryCards cards={props.configScanCards} />
          <details style="margin-top: 12px;">
            <summary>{messages.details}</summary>
            <pre>{props.configScanJson}</pre>
          </details>
        </article>
        <article class="panel">
          <div class="eyebrow">
            {messages.latestScans} · {messages.exposureScan}
          </div>
          <SummaryCards cards={props.exposureScanCards} />
          <details style="margin-top: 12px;">
            <summary>{messages.details}</summary>
            <pre>{props.exposureScanJson}</pre>
          </details>
        </article>
      </section>
    </section>
  );
}
