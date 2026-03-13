import type {
  PluginHookAfterToolCallEvent,
  PluginHookBeforeToolCallEvent,
  PluginHookBeforeToolCallResult,
  PluginHookMessageReceivedEvent,
  PluginHookToolContext,
} from "./types/openclaw-events.js";

// Re-export so callers only need to import from one place.
export type {
  PluginHookAfterToolCallEvent,
  PluginHookBeforeToolCallEvent,
  PluginHookBeforeToolCallResult,
  PluginHookMessageReceivedEvent,
  PluginHookToolContext,
};

export type OpenClawPluginLogger = {
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
  debug?: (message: string) => void;
};

export type OpenClawPluginCommandDefinition = {
  name: string;
  description: string;
  acceptsArgs?: boolean;
  requireAuth?: boolean;
  handler: (ctx: unknown) => unknown | Promise<unknown>;
};

export type OpenClawPluginServiceContext = {
  config?: unknown;
  workspaceDir?: string;
  stateDir?: string;
  logger: OpenClawPluginLogger;
};

export type OpenClawPluginService = {
  id: string;
  start: (ctx: OpenClawPluginServiceContext) => void | Promise<void>;
  stop?: (ctx: OpenClawPluginServiceContext) => void | Promise<void>;
};

export type OpenClawRuntimeModelAuth = {
  provider: string;
  model?: string;
  apiKey?: string;
  source?: string;
};

export type OpenClawPluginRuntime = {
  config?: {
    loadConfig?: () => Promise<unknown>;
    writeConfigFile?: (cfg: unknown) => Promise<void>;
  };
  state?: {
    resolveStateDir?: (opts?: { ensure?: boolean }) => Promise<string>;
  };
  modelAuth?: {
    resolveApiKeyForProvider?: (params: {
      provider: string;
      cfg?: unknown;
    }) => Promise<OpenClawRuntimeModelAuth>;
  };
  subagent?: {
    run?: (params: {
      sessionKey: string;
      message: string;
      extraSystemPrompt?: string;
      lane?: string;
      deliver?: boolean;
      idempotencyKey?: string;
    }) => Promise<{ runId: string }>;
    waitForRun?: (params: {
      runId: string;
      timeoutMs?: number;
    }) => Promise<{ status: "ok" | "error" | "timeout"; error?: string }>;
  };
};

/** Typed overloads for api.on() - each hook name maps to its concrete event type. */
export type OpenClawPluginOnFn = {
  (
    hookName: "before_tool_call",
    handler: (
      event: PluginHookBeforeToolCallEvent,
      ctx: PluginHookToolContext,
    ) => PluginHookBeforeToolCallResult | Promise<PluginHookBeforeToolCallResult | void> | void,
    opts?: unknown,
  ): void;
  (
    hookName: "after_tool_call",
    handler: (event: PluginHookAfterToolCallEvent, ctx: PluginHookToolContext) => unknown,
    opts?: unknown,
  ): void;
  (
    hookName: "message_received",
    handler: (event: PluginHookMessageReceivedEvent, ctx: unknown) => unknown,
    opts?: unknown,
  ): void;
  // Generic fallback for all other hook names
  (hookName: string, handler: (event: unknown, ctx: unknown) => unknown, opts?: unknown): void;
};

export type OpenClawPluginApi = {
  pluginConfig?: Record<string, unknown>;
  logger: OpenClawPluginLogger;
  registerCommand?: (command: OpenClawPluginCommandDefinition) => void;
  registerService?: (service: OpenClawPluginService) => void;
  on?: OpenClawPluginOnFn;
  resolvePath?: (input: string) => string;
  runtime?: OpenClawPluginRuntime;
  config?: unknown;
  id?: string;
  name?: string;
};

export type OpenClawPluginDefinition = {
  id: string;
  name?: string;
  description?: string;
  version?: string;
  register: (api: OpenClawPluginApi) => void | Promise<void>;
};
