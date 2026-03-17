import { randomUUID } from "node:crypto";
import type { ClawGuardConfig } from "../config/types.js";
import type { OpenClawPluginApi } from "../openclaw.js";

export type GuardModelAdapter = {
  isAvailable: boolean;
  provider?: string;
  runSecurityPrompt: (params: {
    sessionKey: string;
    prompt: string;
    extraSystemPrompt?: string;
    timeoutMs?: number;
  }) => Promise<{
    ok: boolean;
    runId?: string;
    status?: "ok" | "error" | "timeout";
    error?: string;
    assistantText?: string;
  }>;
};

export function createGuardModelAdapter(
  api: OpenClawPluginApi,
  cfg: ClawGuardConfig,
): GuardModelAdapter {
  const runtime = api.runtime;
  const provider = cfg.model.provider;
  const isAvailable = Boolean(runtime?.subagent?.run && runtime?.subagent?.waitForRun);
  const outputByRunId = new Map<string, string>();
  const waitersByRunId = new Map<string, (text: string) => void>();

  // Capture the final assistant text for security subagent runs so callers can parse structured decisions.
  api.on?.("llm_output", (event) => {
    const payload = event as { runId?: string; assistantTexts?: unknown };
    const runId = typeof payload.runId === "string" ? payload.runId.trim() : "";
    if (!runId || !Array.isArray(payload.assistantTexts)) {
      return;
    }
    const text = payload.assistantTexts.filter((value): value is string => typeof value === "string").join("\n").trim();
    if (!text) {
      return;
    }
    outputByRunId.set(runId, text);
    const waiter = waitersByRunId.get(runId);
    if (waiter) {
      waitersByRunId.delete(runId);
      waiter(text);
    }
  });

  const waitForAssistantText = async (runId: string, timeoutMs: number): Promise<string | undefined> => {
    const existing = outputByRunId.get(runId);
    if (existing) {
      outputByRunId.delete(runId);
      return existing;
    }
    return await new Promise<string | undefined>((resolve) => {
      const timer = setTimeout(() => {
        waitersByRunId.delete(runId);
        resolve(undefined);
      }, timeoutMs);
      waitersByRunId.set(runId, (text) => {
        clearTimeout(timer);
        outputByRunId.delete(runId);
        resolve(text);
      });
    });
  };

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
        extraSystemPrompt: params.extraSystemPrompt,
        deliver: false,
        lane: "security",
        idempotencyKey: randomUUID(),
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

      return {
        ok: true,
        runId: runResult.runId,
        status: waitResult.status,
        assistantText: await waitForAssistantText(runResult.runId, 1000),
      };
    },
  };
}
