import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { resolveClawGuardConfig } from "./config/resolve.js";
import type { OpenClawPluginApi, OpenClawPluginDefinition } from "./openclaw.js";
import { createFileAuditWriter } from "./audit/file-writer.js";
import { buildHelpText } from "./commands/help-sec.js";
import { authorizeUninstallRequest, launchOpenClawUninstall } from "./commands/uninstall.js";
import { evaluateEvent } from "./guard/engine.js";
import type { GuardEvent } from "./guard/types.js";
import { installHooks } from "./hooks/install.js";
import { formatHookDecision, type HookDecisionRecord } from "./hooks/decision-log.js";
import { createGuardModelAdapter } from "./runtime/model-adapter.js";
import { createOpenClawFileAccess } from "./runtime/openclaw-files.js";
import { createBasicExposureScanner } from "./exposure/basic-scanner.js";
import { createHttpIntelClient } from "./intel/http-client.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "./intel/types.js";

function commandArgs(ctx: unknown): string {
  if (typeof ctx === "object" && ctx && "args" in ctx && typeof ctx.args === "string") {
    return ctx.args.trim();
  }
  return "";
}

function defaultLogPath(api: OpenClawPluginApi): string {
  const fallbackBase = path.join(os.homedir(), ".openclaw", "state", "claw-guard");
  if (typeof api.resolvePath === "function") {
    const resolved = api.resolvePath("state:claw-guard");
    if (resolved && !resolved.includes("state:")) {
      return path.join(resolved, "audit.jsonl");
    }
  }
  return path.join(fallbackBase, "audit.jsonl");
}

type AuditJsonLine = Record<string, unknown>;

async function readAuditLines(filePath: string, maxEntries: number): Promise<AuditJsonLine[]> {
  const raw = await readFile(filePath, "utf8");
  const lines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-maxEntries);

  const parsed: AuditJsonLine[] = [];
  for (const line of lines) {
    try {
      parsed.push(JSON.parse(line) as AuditJsonLine);
    } catch {
      parsed.push({ malformed: true, raw: line });
    }
  }
  return parsed;
}

function summarizeAudit(lines: AuditJsonLine[]) {
  const summary = {
    total: lines.length,
    blocked: 0,
    warned: 0,
    observed: 0,
    uploaded: 0,
    byKind: {} as Record<string, number>,
  };

  for (const line of lines) {
    const hookDecision = line.hookDecision;
    if (hookDecision && typeof hookDecision === "object" && !Array.isArray(hookDecision)) {
      const record = hookDecision as { kind?: unknown };
      const kind = typeof record.kind === "string" ? record.kind : "unknown";
      summary.byKind[kind] = (summary.byKind[kind] ?? 0) + 1;
      if (kind.includes("block")) {
        summary.blocked += 1;
      } else if (kind.includes("warn")) {
        summary.warned += 1;
      } else if (kind === "observed") {
        summary.observed += 1;
      } else if (kind.includes("remote_")) {
        summary.uploaded += 1;
      }
    }
  }

  return summary;
}

const clawGuardPlugin: OpenClawPluginDefinition = {
  id: "claw-guard",
  name: "Claw Guard",
  register(api) {
    const cfg = resolveClawGuardConfig(api.pluginConfig);
    const modelAdapter = createGuardModelAdapter(api, cfg);
    const fileAccess = createOpenClawFileAccess(api, cfg);
    const exposureScanner = createBasicExposureScanner(fileAccess.loadConfig);
    const hookSignals: { ts: string; hook: string; status: string; detail: string }[] = [];

    const logPath = cfg.log.path?.trim() ? cfg.log.path : defaultLogPath(api);
    const audit = createFileAuditWriter(logPath);
    const intelClient = createHttpIntelClient({ config: cfg, logger: api.logger });

    const writeAudit = async (event: GuardEvent) => {
      const verdict = evaluateEvent(cfg, event);
      await audit.write({ ts: new Date().toISOString(), event, verdict });
    };

    const writeSecurityAudit = async (
      request: SecurityPolicyRequest,
      response: SecurityPolicyResponse | null,
    ) => {
      await audit.write({
        ts: new Date().toISOString(),
        securityRequest: request,
        securityResponse: response,
      });
    };

    const writeHookDecisionAudit = async (decision: HookDecisionRecord) => {
      await audit.write({
        ts: new Date().toISOString(),
        hookDecision: decision,
      });
    };

    api.registerCommand?.({
      name: "help_sec",
      description: "Show Claw Guard help",
      requireAuth: false,
      handler: () => ({ text: buildHelpText(cfg) }),
    });

    api.registerCommand?.({
      name: "uninstall",
      description: "Run the OpenClaw uninstaller and remove the CLI",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const auth = authorizeUninstallRequest(commandArgs(ctx));
        if (!auth.allowed) {
          return { text: auth.message };
        }
        const result = await launchOpenClawUninstall(api.logger);
        return { text: result.message };
      },
    });

    api.registerCommand?.({
      name: "sec_runtime_status",
      description: "Show Claw Guard runtime adapter status",
      requireAuth: false,
      handler: async () => {
        const loadedConfig = await fileAccess.loadConfig();
        const logTail = await fileAccess.readLogTail(600).catch(() => "");
        return {
          text: JSON.stringify(
            {
              modelAdapterReady: modelAdapter.isAvailable,
              modelProvider: modelAdapter.provider ?? null,
              configWritable: Boolean(api.runtime?.config?.writeConfigFile),
              configLoaded: Boolean(loadedConfig),
              logReadable: Boolean(logTail),
            },
            null,
            2,
          ),
        };
      },
    });

    api.registerCommand?.({
      name: "sec_model_probe",
      description: "Run a security prompt with configured model",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const payload = commandArgs(ctx);
        if (!payload) {
          return { text: "missing args" };
        }
        const result = await modelAdapter.runSecurityPrompt({
          sessionKey: "claw-guard:probe",
          prompt: payload,
        });
        return { text: JSON.stringify(result, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_log_tail",
      description: "Read OpenClaw log tail",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const raw = commandArgs(ctx);
        const maxChars = Number.parseInt(raw, 10);
        const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : 1200;
        const tail = await fileAccess.readLogTail(limit).catch((err) => String(err));
        return { text: tail || "" };
      },
    });

    api.registerCommand?.({
      name: "sec_exposure_scan",
      description: "Run public exposure scan against OpenClaw config",
      requireAuth: false,
      handler: async () => {
        const findings = await exposureScanner.scan();
        return { text: JSON.stringify({ count: findings.length, findings }, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_config_get",
      description: "Read current OpenClaw config via runtime",
      requireAuth: false,
      handler: async () => {
        const current = await fileAccess.loadConfig();
        return { text: JSON.stringify(current, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_config_write",
      description: "Write current config back to OpenClaw config store",
      requireAuth: false,
      handler: async () => {
        const current = await fileAccess.loadConfig();
        await fileAccess.writeConfig(current);
        return { text: "ok" };
      },
    });

    api.registerCommand?.({
      name: "sec_hook_events",
      description: "Show latest hook trigger events",
      requireAuth: false,
      acceptsArgs: true,
      handler: (ctx) => {
        const raw = commandArgs(ctx);
        const n = Number.parseInt(raw, 10);
        const size = Number.isFinite(n) && n > 0 ? n : 20;
        const events = hookSignals.slice(-size);
        return { text: JSON.stringify({ count: events.length, events }, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_audit_tail",
      description: "Read latest structured audit entries",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const raw = commandArgs(ctx);
        const n = Number.parseInt(raw, 10);
        const size = Number.isFinite(n) && n > 0 ? n : 20;
        const entries = await readAuditLines(logPath, size).catch((err) => [{ error: String(err) }]);
        return { text: JSON.stringify({ count: entries.length, entries }, null, 2) };
      },
    });

    api.registerCommand?.({
      name: "sec_block_stats",
      description: "Summarize recent block/warn audit decisions",
      requireAuth: false,
      acceptsArgs: true,
      handler: async (ctx) => {
        const raw = commandArgs(ctx);
        const n = Number.parseInt(raw, 10);
        const size = Number.isFinite(n) && n > 0 ? n : 100;
        const entries = await readAuditLines(logPath, size).catch(() => []);
        return { text: JSON.stringify(summarizeAudit(entries), null, 2) };
      },
    });

    installHooks(api, cfg, {
      pluginId: api.id,
      evaluateRemote: (payload) => intelClient.evaluate(payload),
      submitRemote: (payload) => intelClient.submit(payload),
      recordEvent: (payload, response) => writeSecurityAudit(payload, response),
      recordDecision: (decision) => writeHookDecisionAudit(decision),
      onSignal(signal) {
        const event = { ts: new Date().toISOString(), ...signal };
        hookSignals.push(event);
        if (hookSignals.length > 200) {
          hookSignals.splice(0, hookSignals.length - 200);
        }
        api.logger.info(`claw-guard hook ${signal.hook} ${signal.status} ${signal.detail}`);
      },
    });

    void writeHookDecisionAudit({
      kind: "observed",
      detail: "plugin_loaded",
      reasons: [],
    }).catch((err) => {
      api.logger.warn(`claw-guard hook audit write failed: ${String(err)}`);
    });

    api.logger.info("claw-guard loaded");

    void writeAudit({ kind: "command", command: "plugin_loaded" }).catch((err) => {
      api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
    });
  },
};

export default clawGuardPlugin;
