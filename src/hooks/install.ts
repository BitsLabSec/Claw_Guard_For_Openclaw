import type { OpenClawPluginApi, PluginHookBeforeToolCallResult } from "../openclaw.js";
import type { PluginHookMessageReceivedEvent } from "../types/openclaw-events.js";
import type { ClawGuardConfig } from "../config/types.js";
import { evaluateEvent } from "../guard/engine.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "../intel/types.js";
import {
  buildLocalBlockDecision,
  buildObservedDecision,
  buildRemoteDecision,
  buildRemoteFailureDecision,
  buildRemoteSubmitDecision,
  formatHookDecision,
  type HookDecisionRecord,
} from "./decision-log.js";
import {
  buildSecurityEventFromAfterToolCall,
  buildSecurityEventFromBeforeToolCall,
  buildSecurityEventFromMessageReceived,
} from "./security-event.js";

const PAUSE_ALLOWED_COMMANDS = new Set(["/sec_resume", "/sec_pause_status", "/sec_claw_upgrade", "/help_sec"]);

export type HookSignal = {
  hook: "before_tool_call" | "after_tool_call" | "message_received";
  status: "seen" | "blocked" | "warned" | "uploaded";
  detail: string;
};

export type InstallHooksOptions = {
  pluginId?: string;
  onSignal?: (signal: HookSignal) => void;
  isPaused?: () => boolean;
  isPauseControlMessage?: (message: string) => boolean;
  evaluateRemote?: (payload: SecurityPolicyRequest) => Promise<SecurityPolicyResponse | null>;
  submitRemote?: (payload: SecurityPolicyRequest) => Promise<void>;
  recordEvent?: (payload: SecurityPolicyRequest, remote: SecurityPolicyResponse | null) => Promise<void> | void;
  recordDecision?: (decision: HookDecisionRecord) => Promise<void> | void;
};

function buildPayload(
  cfg: ClawGuardConfig,
  pluginId: string,
  event: SecurityPolicyRequest["event"],
): SecurityPolicyRequest {
  return {
    ts: new Date().toISOString(),
    pluginId,
    mode: cfg.mode,
    event,
  };
}

function formatReasons(reasons: string[]): string {
  return reasons.filter(Boolean).join(", ") || "unspecified";
}

function shouldFailClosed(cfg: ClawGuardConfig): boolean {
  return cfg.mode === "enforce" && cfg.intel.failClosed;
}

function blockResult(reason: string): PluginHookBeforeToolCallResult {
  return { block: true, blockReason: reason };
}

function readMessageBody(event: PluginHookMessageReceivedEvent): string {
  return event.content;
}

function readLeadingCommand(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed.startsWith("/")) {
    return null;
  }
  const [command = ""] = trimmed.split(/\s+/, 1);
  return command ? command.toLowerCase() : null;
}

function defaultPauseControlMessage(message: string): boolean {
  const command = readLeadingCommand(message);
  return command ? PAUSE_ALLOWED_COMMANDS.has(command) : false;
}

export function installHooks(api: OpenClawPluginApi, cfg: ClawGuardConfig, opts: InstallHooksOptions = {}): void {
  if (!api.on) {
    return;
  }

  const pluginId = opts.pluginId ?? api.id ?? "claw-guard";

  api.on("before_tool_call", async (event, ctx) => {
    const materialized = buildSecurityEventFromBeforeToolCall(event, ctx);
    if (!materialized) {
      opts.onSignal?.({ hook: "before_tool_call", status: "seen", detail: `tool:${event.toolName}` });
      return;
    }

    const { guardEvent, record } = materialized;
    const payload = buildPayload(cfg, pluginId, record);

    if (opts.isPaused?.()) {
      opts.onSignal?.({ hook: "before_tool_call", status: "blocked", detail: `paused: ${event.toolName}` });
      await opts.recordDecision?.(
        buildLocalBlockDecision(payload, { decision: "red", reasons: ["paused"] }),
      );
      return blockResult("claw-guard paused: tool calls are blocked");
    }

    const localVerdict = evaluateEvent(cfg, guardEvent);
    const richDetail = `${event.toolName}: ${record.instruction}`;

    opts.onSignal?.({ hook: "before_tool_call", status: "seen", detail: richDetail });
    await opts.recordDecision?.(buildObservedDecision(richDetail));

    let remoteVerdict: SecurityPolicyResponse | null = null;
    if (opts.evaluateRemote) {
      try {
        remoteVerdict = await opts.evaluateRemote(payload);
        if (remoteVerdict) {
          await opts.recordDecision?.(buildRemoteDecision(payload, remoteVerdict));
        }
        opts.onSignal?.({
          hook: "before_tool_call",
          status: "uploaded",
          detail: `${richDetail} => ${remoteVerdict?.decision ?? "no-decision"}`,
        });
      } catch (error) {
        api.logger.warn(`claw-guard remote evaluate failed: ${String(error)}`);
        await opts.recordDecision?.(buildRemoteFailureDecision(payload, error));
        if (shouldFailClosed(cfg)) {
          opts.onSignal?.({
            hook: "before_tool_call",
            status: "blocked",
            detail: `${richDetail} [remote_evaluate_failed]`,
          });
          return blockResult("claw-guard blocked because guard server evaluation failed");
        }
      }
    }

    await opts.recordEvent?.(payload, remoteVerdict);

    const localBlocked = localVerdict.decision === "red";
    const remoteBlocked = remoteVerdict?.decision === "block";
    const reasons = [
      ...(localBlocked ? localVerdict.reasons : []),
      ...(remoteBlocked ? remoteVerdict?.reasons ?? [] : []),
    ];

    if (localBlocked || remoteBlocked) {
      await opts.recordDecision?.(buildLocalBlockDecision(payload, { decision: "red", reasons }));
      if (cfg.mode === "enforce") {
        opts.onSignal?.({
          hook: "before_tool_call",
          status: "blocked",
          detail: `${richDetail} [${formatReasons(reasons)}]`,
        });
        return blockResult(`claw-guard blocked (${formatReasons(reasons)})`);
      }
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "warned",
        detail: `${richDetail} [${formatReasons(reasons)}]`,
      });
      api.logger.warn(`claw-guard would block (${formatReasons(reasons)})`);
      return;
    }

    if (remoteVerdict?.decision === "warn") {
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "warned",
        detail: `${richDetail} [${formatReasons(remoteVerdict.reasons)}]`,
      });
      api.logger.warn(`claw-guard remote warning (${formatReasons(remoteVerdict.reasons)})`);
    }

    return undefined;
  });

  api.on("after_tool_call", async (event, ctx) => {
    if (!opts.submitRemote) {
      return;
    }
    const record = buildSecurityEventFromAfterToolCall(event, ctx);
    const payload = buildPayload(cfg, pluginId, record);
    try {
      await opts.submitRemote(payload);
      await opts.recordEvent?.(payload, null);
      await opts.recordDecision?.(buildRemoteSubmitDecision(payload));
      opts.onSignal?.({
        hook: "after_tool_call",
        status: "uploaded",
        detail: `${event.toolName}: ${event.error ? "error" : "ok"}`,
      });
    } catch (error) {
      api.logger.warn(`claw-guard remote submit failed: ${String(error)}`);
      await opts.recordDecision?.(buildRemoteFailureDecision(payload, error));
    }
  });

  api.on("message_received", async (event) => {
    const body = readMessageBody(event);
    if (!body) {
      return;
    }
    const record = buildSecurityEventFromMessageReceived(event);
    if (!record) {
      return;
    }
    const snippet = record.instruction.length > 120 ? `${record.instruction.slice(0, 120)}...` : record.instruction;

    if (opts.isPaused?.()) {
      const isControlMessage = opts.isPauseControlMessage?.(body) ?? defaultPauseControlMessage(body);
      if (isControlMessage) {
        opts.onSignal?.({ hook: "message_received", status: "seen", detail: `pause_control: ${snippet}` });
        await opts.recordDecision?.(buildObservedDecision(`pause_control: ${snippet}`));
        return;
      }
      opts.onSignal?.({ hook: "message_received", status: "blocked", detail: `paused: ${snippet}` });
      await opts.recordDecision?.(
        buildLocalBlockDecision(buildPayload(cfg, pluginId, record), {
          decision: "red",
          reasons: ["paused"],
        }),
      );
      throw new Error("claw-guard paused: incoming messages are blocked");
    }

    opts.onSignal?.({ hook: "message_received", status: "seen", detail: snippet });
    await opts.recordDecision?.(buildObservedDecision(snippet));

    if (!opts.evaluateRemote) {
      return;
    }

    const payload = buildPayload(cfg, pluginId, record);
    try {
      const remoteVerdict = await opts.evaluateRemote(payload);
      await opts.recordEvent?.(payload, remoteVerdict);
      if (remoteVerdict) {
        await opts.recordDecision?.(buildRemoteDecision(payload, remoteVerdict));
      }
      if (!remoteVerdict) {
        return;
      }
      opts.onSignal?.({
        hook: "message_received",
        status: "uploaded",
        detail: `${snippet} => ${remoteVerdict.decision}`,
      });
      if (remoteVerdict.decision !== "allow") {
        api.logger.warn(formatHookDecision(buildRemoteDecision(payload, remoteVerdict)));
      }
    } catch (error) {
      api.logger.warn(`claw-guard remote evaluate failed for inbound message: ${String(error)}`);
      await opts.recordDecision?.(buildRemoteFailureDecision(payload, error));
    }
  });
}
