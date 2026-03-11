import type { OpenClawPluginApi } from "../openclaw.js";
import type { ClawGuardConfig } from "../config/types.js";
import { evaluateEvent } from "../guard/engine.js";
import type { GuardEvent } from "../guard/types.js";

export type HookSignal = {
  hook: "before_tool_call" | "message_received";
  status: "seen" | "blocked" | "warned";
  detail: string;
};

export type InstallHooksOptions = {
  onSignal?: (signal: HookSignal) => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readToolEvent(event: unknown): GuardEvent | null {
  // TODO(hook-adapter): 改为基于 OpenClaw 官方工具元数据的稳定映射，减少 name 启发式判断
  if (!isRecord(event)) {
    return null;
  }
  const tool = event.tool;
  const args = event.args;
  if (!isRecord(tool) || !isRecord(args)) {
    return null;
  }
  const name = typeof tool.name === "string" ? tool.name : "";
  if (!name) {
    return null;
  }
  if (name === "exec" || name === "shell" || name === "command") {
    const command = typeof args.command === "string" ? args.command : "";
    if (command) {
      return { kind: "command", command, args: typeof args.args === "string" ? args.args : undefined };
    }
  }
  if (name === "read_file" || name === "write_file" || name === "delete_file") {
    const p = typeof args.path === "string" ? args.path : "";
    if (p) {
      const action = name === "read_file" ? "read" : name === "write_file" ? "write" : "delete";
      return { kind: "file", action, path: p };
    }
  }
  if (name === "web_fetch" || name === "browse" || name === "http") {
    const url = typeof args.url === "string" ? args.url : "";
    if (url) {
      return { kind: "url", url };
    }
  }
  return null;
}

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

function readMessageBody(event: unknown): string {
  if (!isRecord(event)) {
    return "";
  }
  if (typeof event.body === "string") {
    return event.body;
  }
  if (typeof event.commandBody === "string") {
    return event.commandBody;
  }
  if (isRecord(event.message) && typeof event.message.body === "string") {
    return event.message.body;
  }
  return "";
}

export function installHooks(api: OpenClawPluginApi, cfg: ClawGuardConfig, opts: InstallHooksOptions = {}): void {
  if (!api.on) {
    return; 
  }

  api.on("before_tool_call", (event) => {
    const guardEvent = readToolEvent(event);
    if (!guardEvent) {
      return;
    }
    opts.onSignal?.({ hook: "before_tool_call", status: "seen", detail: guardEvent.kind });

    // TODO(install-policy): 将安装行为识别迁移为可配置策略 DSL（前缀/正则/上下文）
    if (
      cfg.intercept.installOperations &&
      guardEvent.kind === "command" &&
      isInstallOperation(guardEvent.command)
    ) {
      opts.onSignal?.({ hook: "before_tool_call", status: "blocked", detail: "install_operation" });
      throw new Error("claw-guard blocked supply-chain install operation");
    }

    const verdict = evaluateEvent(cfg, guardEvent);
    if (verdict.decision === "red") {
      if (cfg.mode === "enforce") {
        opts.onSignal?.({ hook: "before_tool_call", status: "blocked", detail: verdict.reasons.join(",") });
        throw new Error(`claw-guard blocked (${verdict.reasons.join(", ")})`);
      }
      opts.onSignal?.({ hook: "before_tool_call", status: "warned", detail: verdict.reasons.join(",") });
      api.logger.warn(`claw-guard would block (${verdict.reasons.join(", ")})`);
    }
  });

  api.on("message_received", (event) => {
    if (!cfg.intercept.installOperations) {
      return;
    }
    const body = readMessageBody(event);
    if (!body) {
      return;
    }
    opts.onSignal?.({ hook: "message_received", status: "seen", detail: "message" });
    // TODO(message-guard): 增加下载/社工类语义识别，覆盖“下载 skill.md”这类弱提示文本
    if (isInstallOperation(body)) {
      opts.onSignal?.({ hook: "message_received", status: "blocked", detail: "install_instruction" });
      throw new Error("claw-guard blocked install instruction in message");
    }
  });
}
