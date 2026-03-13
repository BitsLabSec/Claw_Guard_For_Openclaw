import type { OpenClawPluginApi, PluginHookBeforeToolCallResult } from "../openclaw.js";
import type { PluginHookMessageReceivedEvent } from "../types/openclaw-events.js";
import type { ClawGuardConfig } from "../config/types.js";
import { evaluateEvent } from "../guard/engine.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "../intel/types.js";
import {
  buildLocalBlockDecision,
  buildLocalWarnDecision,
  buildObservedDecision,
  buildRemoteDecision,
  buildRemoteFailureDecision,
  type HookDecisionRecord,
} from "./decision-log.js";
import {
  buildSecurityEventFromBeforeToolCall,
  buildSecurityEventFromMessageReceived,
} from "./security-event.js";
import { sendChannelWarning } from "./channel-warning.js";

const PAUSE_ALLOWED_COMMANDS = new Set(["/sec_resume", "/sec_pause_status", "/sec_claw_upgrade", "/help_sec"]);

export type HookSignal = {
  hook: "before_tool_call" | "message_received";
  status: "seen" | "blocked" | "warned" | "uploaded";
  detail: string;
};

export type InstallHooksOptions = {
  pluginId?: string;
  onSignal?: (signal: HookSignal) => void;
  isPaused?: () => boolean;
  isPauseControlMessage?: (message: string) => boolean;
  evaluateRemote?: (payload: SecurityPolicyRequest) => Promise<SecurityPolicyResponse | null>;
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

function isMeaningfulLocalWarning(reasons: string[]): boolean {
  return reasons.some((reason) => reason && reason !== "default");
}

function shouldFailClosed(cfg: ClawGuardConfig): boolean {
  return cfg.mode === "enforce" && cfg.intel.failClosed;
}

function blockResult(reason: string): PluginHookBeforeToolCallResult {
  return { block: true, blockReason: reason };
}

async function maybeSendHookWarning(params: {
  api: OpenClawPluginApi;
  cfg: ClawGuardConfig;
  sessionKey?: string;
  severity: "yellow" | "red";
  action: "warn" | "block";
  toolName: string;
  instruction: string;
  reasons: string[];
}): Promise<void> {
  if (!params.sessionKey || params.reasons.length === 0) {
    return;
  }
  await sendChannelWarning(params);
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
      await maybeSendHookWarning({
        api,
        cfg,
        sessionKey: ctx.sessionKey,
        severity: "red",
        action: "block",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons: ["paused"],
      });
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
          await maybeSendHookWarning({
            api,
            cfg,
            sessionKey: ctx.sessionKey,
            severity: "red",
            action: "block",
            toolName: event.toolName,
            instruction: record.instruction,
            reasons: ["remote_evaluate_failed"],
          });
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
    const localWarned = localVerdict.decision === "yellow" && isMeaningfulLocalWarning(localVerdict.reasons);
    const remoteBlocked = remoteVerdict?.decision === "block";
    const reasons = [
      ...(localBlocked ? localVerdict.reasons : []),
      ...(remoteBlocked ? remoteVerdict?.reasons ?? [] : []),
    ];

    if (localBlocked || remoteBlocked) {
      await maybeSendHookWarning({
        api,
        cfg,
        sessionKey: ctx.sessionKey,
        severity: "red",
        action: cfg.mode === "enforce" ? "block" : "warn",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons,
      });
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

    const warningReasons = [
      ...(localWarned ? localVerdict.reasons : []),
      ...(remoteVerdict?.decision === "warn" ? remoteVerdict.reasons : []),
    ];

    if (localWarned) {
      await opts.recordDecision?.(buildLocalWarnDecision(payload, localVerdict));
    }

    if (warningReasons.length > 0) {
      await maybeSendHookWarning({
        api,
        cfg,
        sessionKey: ctx.sessionKey,
        severity: "yellow",
        action: "warn",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons: warningReasons,
      });
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "warned",
        detail: `${richDetail} [${formatReasons(warningReasons)}]`,
      });
      api.logger.warn(`claw-guard warning (${formatReasons(warningReasons)})`);
    }

    return undefined;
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
  });
}
