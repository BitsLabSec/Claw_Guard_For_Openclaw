import type { PluginHookBeforeToolCallEvent } from "../types/openclaw-events.js";
import type { GuardEvent } from "../guard/types.js";

type CommandToolMetadata = {
  kind: "command";
  commandPaths: string[];
  argsPaths?: string[];
};

type FileToolMetadata = {
  kind: "file";
  action: "read" | "write" | "delete";
  pathPaths: string[];
};

type UrlToolMetadata = {
  kind: "url";
  urlPaths: string[];
  fallbackToToolCall?: boolean;
};

type GenericToolCallMetadata = {
  kind: "tool_call";
};

type ToolMetadata = CommandToolMetadata | FileToolMetadata | UrlToolMetadata | GenericToolCallMetadata;

const TOOL_NAME_ALIASES: Record<string, string> = {
  bash: "exec",
  "apply-patch": "apply_patch",
  shell: "exec",
  command: "exec",
  exec_command: "exec",
  run_command: "exec",
  terminal: "exec",
  read_file: "read",
  write_file: "write",
  delete_file: "delete_file",
  browse: "web_fetch",
  http: "web_fetch",
};

const TOOL_METADATA: Record<string, ToolMetadata> = {
  exec: {
    kind: "command",
    commandPaths: ["command", "cmd"],
    argsPaths: ["args"],
  },
  read: {
    kind: "file",
    action: "read",
    pathPaths: ["path"],
  },
  write: {
    kind: "file",
    action: "write",
    pathPaths: ["path"],
  },
  edit: {
    kind: "file",
    action: "write",
    pathPaths: ["path"],
  },
  apply_patch: {
    kind: "file",
    action: "write",
    pathPaths: ["path"],
  },
  delete_file: {
    kind: "file",
    action: "delete",
    pathPaths: ["path"],
  },
  web_fetch: {
    kind: "url",
    urlPaths: ["url"],
  },
  browser: {
    kind: "url",
    urlPaths: ["targetUrl", "url", "request.url"],
    fallbackToToolCall: true,
  },
  process: {
    kind: "tool_call",
  },
  canvas: {
    kind: "tool_call",
  },
  nodes: {
    kind: "tool_call",
  },
  cron: {
    kind: "tool_call",
  },
  message: {
    kind: "tool_call",
  },
  tts: {
    kind: "tool_call",
  },
  gateway: {
    kind: "tool_call",
  },
  agents_list: {
    kind: "tool_call",
  },
  sessions_list: {
    kind: "tool_call",
  },
  sessions_history: {
    kind: "tool_call",
  },
  sessions_send: {
    kind: "tool_call",
  },
  sessions_spawn: {
    kind: "tool_call",
  },
  subagents: {
    kind: "tool_call",
  },
  session_status: {
    kind: "tool_call",
  },
  web_search: {
    kind: "tool_call",
  },
  image: {
    kind: "tool_call",
  },
  pdf: {
    kind: "tool_call",
  },
  memory_search: {
    kind: "tool_call",
  },
  memory_get: {
    kind: "tool_call",
  },
};

function readNestedString(record: Record<string, unknown>, path: string): string | undefined {
  const segments = path.split(".");
  let current: unknown = record;
  for (const segment of segments) {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return undefined;
    }
    if (!(segment in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  if (typeof current !== "string") {
    return undefined;
  }
  return current.trim() ? current : undefined;
}

function firstString(record: Record<string, unknown>, paths: string[]): string | undefined {
  for (const candidate of paths) {
    const value = readNestedString(record, candidate);
    if (value) {
      return value;
    }
  }
  return undefined;
}

function firstStringArray(record: Record<string, unknown>, paths: string[]): string | undefined {
  for (const candidate of paths) {
    const value = candidate.includes(".")
      ? undefined
      : (() => {
          const raw = record[candidate];
          return Array.isArray(raw) ? raw : undefined;
        })();
    if (!value) {
      continue;
    }
    const joined = value.filter((entry) => typeof entry === "string").map((entry) => entry.trim()).filter(Boolean);
    if (joined.length > 0) {
      return joined.join(" ");
    }
  }
  return undefined;
}

export function normalizeHookToolName(toolName: string): string {
  const normalized = toolName.trim().toLowerCase();
  return TOOL_NAME_ALIASES[normalized] ?? normalized;
}

export function readToolEventWithMetadata(event: PluginHookBeforeToolCallEvent): GuardEvent | null {
  const canonicalToolName = normalizeHookToolName(event.toolName);
  const metadata = TOOL_METADATA[canonicalToolName];
  if (!metadata) {
    return { kind: "tool_call", toolName: canonicalToolName, params: event.params };
  }

  if (metadata.kind === "command") {
    const command = firstString(event.params, metadata.commandPaths);
    if (!command) {
      return { kind: "tool_call", toolName: canonicalToolName, params: event.params };
    }
    const args = metadata.argsPaths
      ? firstString(event.params, metadata.argsPaths) ?? firstStringArray(event.params, metadata.argsPaths)
      : undefined;
    return { kind: "command", command, args };
  }

  if (metadata.kind === "file") {
    const filePath = firstString(event.params, metadata.pathPaths);
    if (!filePath) {
      return { kind: "tool_call", toolName: canonicalToolName, params: event.params };
    }
    return { kind: "file", action: metadata.action, path: filePath };
  }

  if (metadata.kind === "tool_call") {
    return { kind: "tool_call", toolName: canonicalToolName, params: event.params };
  }

  const url = firstString(event.params, metadata.urlPaths);
  if (!url) {
    return { kind: "tool_call", toolName: canonicalToolName, params: event.params };
  }
  if (metadata.kind === "url") {
    return { kind: "url", url };
  }
  return null;
}
