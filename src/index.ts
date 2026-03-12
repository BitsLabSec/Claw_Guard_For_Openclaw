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
import { createGuardModelAdapter } from "./runtime/model-adapter.js";
import { createOpenClawFileAccess } from "./runtime/openclaw-files.js";
import { createBasicExposureScanner } from "./exposure/basic-scanner.js";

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

    const writeAudit = async (event: GuardEvent) => {
      const verdict = evaluateEvent(cfg, event);
      await audit.write({ ts: new Date().toISOString(), event, verdict });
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

    installHooks(api, cfg, {
      onSignal(signal) {
        const event = { ts: new Date().toISOString(), ...signal };
        hookSignals.push(event);
        if (hookSignals.length > 200) {
          hookSignals.splice(0, hookSignals.length - 200);
        }
        api.logger.info(`claw-guard hook ${signal.hook} ${signal.status} ${signal.detail}`);
      },
    });

    api.logger.info("claw-guard loaded");

    void writeAudit({ kind: "command", command: "plugin_loaded" }).catch((err) => {
      api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
    });
  },
};

export default clawGuardPlugin;
