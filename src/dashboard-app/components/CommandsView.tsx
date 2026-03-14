import type { DashboardMessages } from "../../i18n/dashboard.js";
import type { DashboardActionState } from "../types.js";
import { SummaryCards } from "./SummaryCards.js";

export function CommandsView(props: {
  messages: DashboardMessages;
  actionState: DashboardActionState;
  latestActionCards: Array<{ title: string; rows: Array<[string, string | number]> }>;
  latestActionJson: string;
  diagnosticsVisible: boolean;
  hooksJson: string;
  auditJson: string;
  disabled: boolean;
  onRefresh: () => void;
  onAction: (action: string) => void;
  onToggleDiagnostics: () => void;
}) {
  const { messages } = props;

  return (
    <section id="view-commands" class="view active">
      <section class="grid">
        <article class="panel">
          <div class="eyebrow">{messages.actions}</div>
          <div class="actions vertical">
            <button type="button" class="primary" disabled={props.disabled} onClick={props.onRefresh}>
              {messages.refresh}
            </button>
            <button type="button" disabled={props.disabled} onClick={() => props.onAction("pause")}>
              {messages.pauseAction}
            </button>
            <button type="button" disabled={props.disabled} onClick={() => props.onAction("resume")}>
              {messages.resumeAction}
            </button>
            <button type="button" disabled={props.disabled} onClick={() => props.onAction("config-scan")}>
              {messages.configScanAction}
            </button>
            <button type="button" disabled={props.disabled} onClick={() => props.onAction("exposure-scan")}>
              {messages.exposureScanAction}
            </button>
            <button type="button" disabled={props.disabled} onClick={props.onToggleDiagnostics}>
              {props.diagnosticsVisible ? messages.hideDiagnostics : messages.showDiagnostics}
            </button>
          </div>
          <div class={props.actionState.kind === "error" ? "error inline-block" : "loading"}>
            {props.actionState.text}
          </div>
        </article>
        <article class="panel">
          <div class="eyebrow">{messages.latestAction}</div>
          <SummaryCards cards={props.latestActionCards} />
          <details style="margin-top: 12px;">
            <summary>{messages.details}</summary>
            <pre>{props.latestActionJson}</pre>
          </details>
        </article>
      </section>

      <section id="diagnostics-section" class={`grid${props.diagnosticsVisible ? "" : " hidden"}`}>
        <article class="panel">
          <div class="eyebrow">
            {messages.diagnostics} · {messages.recentHooks}
          </div>
          <pre>{props.hooksJson}</pre>
        </article>
        <article class="panel">
          <div class="eyebrow">
            {messages.diagnostics} · {messages.recentAuditLines}
          </div>
          <pre>{props.auditJson}</pre>
        </article>
      </section>
    </section>
  );
}
