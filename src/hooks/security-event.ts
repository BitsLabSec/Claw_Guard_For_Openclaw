import type { GuardEvent } from "../guard/types.js";
import type {
  PluginHookAfterToolCallEvent,
  PluginHookBeforeToolCallEvent,
  PluginHookMessageReceivedEvent,
  PluginHookToolContext,
} from "../openclaw.js";
import type { SecurityEventRecord } from "../intel/types.js";
import { readToolEventWithMetadata } from "./tool-metadata.js";

const INSTALL_PATTERNS: Array<[string, RegExp]> = [
  ["plugin_install", /\bopenclaw\s+plugins\s+install\b/i],
  ["skill_install", /\bopenclaw\s+skills\s+install\b/i],
  ["mcp_install", /\bopenclaw\s+mcp\s+install\b/i],
  ["provider_install", /\b(openclaw\s+models\s+auth\b|provider\b.*\b(install|setup|login|auth)\b)/i],
  ["package_install", /\b(npm\s+install|pnpm\s+add|yarn\s+add|bun\s+add)\b/i],
];

function detectInstructionLabels(instruction: string): string[] {
  const labels = new Set<string>();
  const normalized = instruction.trim();
  if (!normalized) {
    return [];
  }
  for (const [label, pattern] of INSTALL_PATTERNS) {
    if (pattern.test(normalized)) {
      labels.add("install_operation");
      labels.add(label);
    }
  }
  if (/https?:\/\//i.test(normalized)) {
    labels.add("url_reference");
  }
  if (/\b(curl|wget|bash|sh|node|python|rm|chmod|chown)\b/i.test(normalized)) {
    labels.add("shell_like");
  }
  return Array.from(labels);
}

function buildContextFields(ctx: PluginHookToolContext | undefined): Partial<SecurityEventRecord> {
  if (!ctx) {
    return {};
  }
  return {
    sessionKey: ctx.sessionKey,
    sessionId: ctx.sessionId,
    runId: ctx.runId,
    toolCallId: ctx.toolCallId,
  };
}

function buildInstructionForGuardEvent(event: GuardEvent): string {
  if (event.kind === "command") {
    return event.args ? `${event.command} ${event.args}` : event.command;
  }
  if (event.kind === "file") {
    return `${event.action} ${event.path}`;
  }
  return event.url;
}

export function buildSecurityEventFromBeforeToolCall(
  event: PluginHookBeforeToolCallEvent,
  ctx?: PluginHookToolContext,
): { guardEvent: GuardEvent; record: SecurityEventRecord } | null {
  const guardEvent = readToolEventWithMetadata(event);
  if (!guardEvent) {
    return null;
  }

  const instruction = buildInstructionForGuardEvent(guardEvent);
  const labels = new Set<string>(detectInstructionLabels(instruction));
  labels.add(`${guardEvent.kind}_operation`);
  if (guardEvent.kind === "file") {
    labels.add(`file_${guardEvent.action}`);
  }
  if (guardEvent.kind === "command") {
    labels.add("command_execution");
  }
  if (guardEvent.kind === "url") {
    labels.add("url_access");
  }

  return {
    guardEvent,
    record: {
      kind: guardEvent.kind,
      source: "before_tool_call",
      instruction,
      labels: Array.from(labels),
      toolName: event.toolName,
      metadata: { params: event.params },
      ...buildContextFields(ctx),
    },
  };
}

export function buildSecurityEventFromAfterToolCall(
  event: PluginHookAfterToolCallEvent,
  ctx?: PluginHookToolContext,
): SecurityEventRecord {
  const labels = new Set<string>(detectInstructionLabels(event.toolName));
  labels.add("tool_result");
  if (event.error) {
    labels.add("tool_error");
  }

  return {
    kind: "tool_result",
    source: "after_tool_call",
    instruction: `${event.toolName}${event.error ? ` failed: ${event.error}` : " completed"}`,
    labels: Array.from(labels),
    toolName: event.toolName,
    metadata: {
      params: event.params,
      durationMs: event.durationMs,
      error: event.error,
      result: event.result,
    },
    ...buildContextFields(ctx),
  };
}

export function buildSecurityEventFromMessageReceived(
  event: PluginHookMessageReceivedEvent,
): SecurityEventRecord | null {
  const instruction = event.content.trim();
  if (!instruction) {
    return null;
  }
  const labels = new Set<string>(detectInstructionLabels(instruction));
  labels.add("message_instruction");
  return {
    kind: "message",
    source: "message_received",
    instruction,
    labels: Array.from(labels),
    metadata: {
      from: event.from,
      timestamp: event.timestamp,
      metadata: event.metadata,
    },
  };
}
