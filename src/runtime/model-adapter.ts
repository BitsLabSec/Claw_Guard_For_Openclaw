import type { ClawGuardConfig } from "../config/types.js";
import type { OpenClawPluginApi } from "../openclaw.js";

export type GuardModelAdapter = {
  isAvailable: boolean;
  provider?: string;
  runSecurityPrompt: (params: {
    sessionKey: string;
    prompt: string;
    timeoutMs?: number;
  }) => Promise<{ ok: boolean; runId?: string; status?: "ok" | "error" | "timeout"; error?: string }>;
};

export function createGuardModelAdapter(
  api: OpenClawPluginApi,
  cfg: ClawGuardConfig,
): GuardModelAdapter {
  const runtime = api.runtime;
  const provider = cfg.model.provider;
  const isAvailable = Boolean(runtime?.subagent?.run && runtime?.subagent?.waitForRun);

  return {
    isAvailable,
    provider,
    async runSecurityPrompt(params) {
      if (!runtime?.subagent?.run || !runtime?.subagent?.waitForRun) {
        return { ok: false, error: "subagent runtime unavailable" };
      }

      if (provider && runtime.modelAuth?.resolveApiKeyForProvider) {
        await runtime.modelAuth.resolveApiKeyForProvider({
          provider,
          cfg: api.config,
        });
      }

      const runResult = await runtime.subagent.run({
        sessionKey: params.sessionKey,
        message: params.prompt,
        deliver: false,
        lane: "security",
      });

      const waitResult = await runtime.subagent.waitForRun({
        runId: runResult.runId,
        timeoutMs: params.timeoutMs ?? 120000,
      });

      if (waitResult.status !== "ok") {
        return {
          ok: false,
          runId: runResult.runId,
          status: waitResult.status,
          error: waitResult.error,
        };
      }

      return { ok: true, runId: runResult.runId, status: waitResult.status };
    },
  };
}

