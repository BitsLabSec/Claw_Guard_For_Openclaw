import type { OpenClawPluginApi } from "../openclaw.js";
import type {
  PluginHookMessageReceivedEvent,
} from "../types/openclaw-events.js";
import type { ClawGuardConfig } from "../config/types.js";
import { evaluateEvent } from "../guard/engine.js";
import { readToolEventWithMetadata } from "./tool-metadata.js";

export type HookSignal = {
  hook: "before_tool_call" | "message_received";
  status: "seen" | "blocked" | "warned";
  detail: string;
};

export type InstallHooksOptions = {
  onSignal?: (signal: HookSignal) => void;
};

function isInstallOperation(command: string): boolean {
  const c = command.toLowerCase().trim();
  if (!c) {
    return false;
  }
  const blockedPatterns = [
    /\bopenclaw\s+plugins\s+install\b/,
    /\bopenclaw\s+skills\s+install\b/,
    /\bopenclaw\s+mcp\s+install\b/,
    /\bnpm\s+install\b/,
    /\bpnpm\s+add\b/,
    /\byarn\s+add\b/,
  ];
  return blockedPatterns.some((pattern) => pattern.test(c));
}

/** Extract the text content from a typed message_received event. */
function readMessageBody(event: PluginHookMessageReceivedEvent): string {
  return event.content;
}

export function installHooks(api: OpenClawPluginApi, cfg: ClawGuardConfig, opts: InstallHooksOptions = {}): void {
  if (!api.on) {
    return;
  }

  api.on("before_tool_call", (event) => {
    const guardEvent = readToolEventWithMetadata(event);
    if (!guardEvent) {
      // Signal unrecognised tool calls with just the tool name for visibility
      opts.onSignal?.({ hook: "before_tool_call", status: "seen", detail: `tool:${event.toolName}` });
      return;
    }

    // Build a rich detail string: "<toolName> <primary_value>"
    let richDetail: string;
    if (guardEvent.kind === "command") {
      richDetail = `${event.toolName}: ${guardEvent.command}${guardEvent.args ? " " + guardEvent.args : ""}`;
    } else if (guardEvent.kind === "file") {
      richDetail = `${event.toolName}(${guardEvent.action}): ${guardEvent.path}`;
    } else if (guardEvent.kind === "url") {
      richDetail = `${event.toolName}: ${guardEvent.url}`;
    } else {
      richDetail = event.toolName;
    }

    opts.onSignal?.({ hook: "before_tool_call", status: "seen", detail: richDetail });

    // TODO(install-policy): 将安装行为识别迁移为可配置策略 DSL（前缀/正则/上下文）
    if (
      cfg.intercept.installOperations &&
      guardEvent.kind === "command" &&
      isInstallOperation(guardEvent.command)
    ) {
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "blocked",
        detail: `install_operation: ${guardEvent.command}`,
      });
      throw new Error("claw-guard blocked supply-chain install operation");
    }

    const verdict = evaluateEvent(cfg, guardEvent);
    if (verdict.decision === "red") {
      const reasons = verdict.reasons.join(",");
      if (cfg.mode === "enforce") {
        opts.onSignal?.({ hook: "before_tool_call", status: "blocked", detail: `${richDetail} [${reasons}]` });
        throw new Error(`claw-guard blocked (${verdict.reasons.join(", ")})`);
      }
      opts.onSignal?.({ hook: "before_tool_call", status: "warned", detail: `${richDetail} [${reasons}]` });
      api.logger.warn(`claw-guard would block (${verdict.reasons.join(", ")})`);
    }
  });

  api.on("message_received", (event) => {
    if (!cfg.intercept.installOperations) {
      return;
    }
    const body = readMessageBody(event); // event.content directly
    if (!body) {
      return;
    }
    // Show first 120 chars of the message as context
    const snippet = body.length > 120 ? body.slice(0, 120) + "..." : body;
    opts.onSignal?.({ hook: "message_received", status: "seen", detail: snippet });
    // TODO(message-guard): 增加下载/社工类语义识别，覆盖"下载 skill.md"这类弱提示文本
    if (isInstallOperation(body)) {
      opts.onSignal?.({
        hook: "message_received",
        status: "blocked",
        detail: `install_instruction: ${snippet}`,
      });
      throw new Error("claw-guard blocked install instruction in message");
    }
  });
}
