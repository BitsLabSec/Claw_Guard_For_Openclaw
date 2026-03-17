import type { DashboardMessages } from "../../i18n/dashboard.js";
import type { DashboardStatus } from "../../dashboard/http.js";

export function OverviewView(props: {
  messages: DashboardMessages;
  status: DashboardStatus | null;
}) {
  const { messages, status } = props;
  const runtimeOk = status ? !status.runtime.paused : false;
  const configOk = status ? status.config.enabled : false;

  return (
    <section id="view-overview" class="view active">
      <section class="grid">
        <article class="panel">
          <div class="eyebrow">{messages.runtime}</div>
          <div class={`badge ${runtimeOk ? "ok" : "warn"}`}>
            {status ? (status.runtime.paused ? messages.paused : messages.active) : messages.waiting}
          </div>
          <dl class="meta">
            {status ? (
              <>
                <dt>{messages.generated}</dt>
                <dd>{status.generatedAt}</dd>
                <dt>{messages.modelAdapter}</dt>
                <dd>{status.runtime.modelAdapterReady ? messages.ready : messages.unavailable}</dd>
                <dt>{messages.modelProvider}</dt>
                <dd>{status.runtime.modelProvider || messages.none}</dd>
                <dt>{messages.logPath}</dt>
                <dd>{status.runtime.logPath}</dd>
                <dt>{messages.snapshotPath}</dt>
                <dd>{status.runtime.snapshotPath}</dd>
                <dt>{messages.snapshotValid}</dt>
                <dd>{status.runtime.snapshot.valid ? messages.yes : messages.no}</dd>
                <dt>{messages.lastAction}</dt>
                <dd>{status.runtime.lastAction || messages.none}</dd>
                <dt>{messages.lastSignal}</dt>
                <dd>{status.runtime.lastSignal || messages.none}</dd>
              </>
            ) : null}
          </dl>
        </article>
        <article class="panel">
          <div class="eyebrow">{messages.config}</div>
          <div class={`badge ${configOk ? "ok" : "warn"}`}>
            {status ? (status.config.enabled ? messages.enabled : messages.disabled) : messages.waiting}
          </div>
          <dl class="meta">
            {status ? (
              <>
                <dt>{messages.mode}</dt>
                <dd>{status.config.mode}</dd>
                <dt>{messages.installInterception}</dt>
                <dd>{status.config.installInterception ? messages.yes : messages.no}</dd>
                <dt>{messages.intelUpload}</dt>
                <dd>{status.config.intelUploadEnabled ? messages.yes : messages.no}</dd>
                <dt>{messages.failClosed}</dt>
                <dd>{status.config.intelFailClosed ? messages.yes : messages.no}</dd>
                <dt>{messages.plugin}</dt>
                <dd>
                  {status.pluginName}
                  {status.version ? ` v${status.version}` : ""}
                </dd>
              </>
            ) : null}
          </dl>
        </article>
      </section>

      <section class="panel">
        <div class="eyebrow">{messages.auditSummary}</div>
        <div class="stats">
          {status
            ? [
                [messages.blocked, status.audit.summary.blocked],
                [messages.warned, status.audit.summary.warned],
                [messages.observed, status.audit.summary.observed],
                [messages.uploaded, status.audit.summary.uploaded],
                [messages.totalLines, status.audit.summary.total],
              ].map(([label, value]) => (
                <div class="stat" key={String(label)}>
                  <div class="eyebrow">{label}</div>
                  <h2>{value}</h2>
                </div>
              ))
            : null}
        </div>
      </section>
    </section>
  );
}
