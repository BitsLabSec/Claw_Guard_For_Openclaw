/**
 * Hook event types mirrored from OpenClaw's PluginHook* definitions.
 * Keep in sync with openclaw-main/src/plugins/types.ts.
 */

/** Fired when an inbound message is received on any channel. */
export type PluginHookMessageReceivedEvent = {
  /** Sender identifier (phone number, user id, etc.). */
  from: string;
  /** Full text content of the message. */
  content: string;
  /** Unix epoch milliseconds when the message was received. */
  timestamp?: number;
  /** Extra channel-specific metadata. */
  metadata?: Record<string, unknown>;
};

/** Fired before a tool is invoked by the agent. */
export type PluginHookBeforeToolCallEvent = {
  /** Registered tool name, e.g. "exec", "computer", "web_search". */
  toolName: string;
  /** Parameters the agent wants to pass to the tool. */
  params: Record<string, unknown>;
  /** Stable run identifier for this agent invocation. */
  runId?: string;
  /** Provider-specific tool call ID when available. */
  toolCallId?: string;
};

export type PluginHookBeforeToolCallResult = {
  params?: Record<string, unknown>;
  block?: boolean;
  blockReason?: string;
};

/** Fired after a tool finishes execution. */
export type PluginHookAfterToolCallEvent = {
  /** Registered tool name, e.g. "exec", "computer", "web_search". */
  toolName: string;
  /** Parameters actually passed to the tool. */
  params: Record<string, unknown>;
  /** Stable run identifier for this agent invocation. */
  runId?: string;
  /** Provider-specific tool call ID when available. */
  toolCallId?: string;
  /** Sanitized tool result when the tool succeeded. */
  result?: unknown;
  /** Error text when the tool failed. */
  error?: string;
  /** Tool duration in milliseconds when available. */
  durationMs?: number;
};

/** Optional context object passed as the second argument to typed hook handlers. */
export type PluginHookToolContext = {
  agentId?: string;
  sessionKey?: string;
  sessionId?: string;
  runId?: string;
  toolCallId?: string;
};
