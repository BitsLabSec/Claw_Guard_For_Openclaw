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
};

type ToolMetadata = CommandToolMetadata | FileToolMetadata | UrlToolMetadata;

const TOOL_NAME_ALIASES: Record<string, string> = {
  bash: "exec",
  "apply-patch": "apply_patch",
  shell: "exec",
  command: "exec",
  read_file: "read",
  write_file: "write",
  delete_file: "delete_file",
  browse: "web_fetch",
  http: "web_fetch",
};

const TOOL_METADATA: Record<string, ToolMetadata> = {
  exec: {
    kind: "command",
    commandPaths: ["command"],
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

export function normalizeHookToolName(toolName: string): string {
  const normalized = toolName.trim().toLowerCase();
  return TOOL_NAME_ALIASES[normalized] ?? normalized;
}

export function readToolEventWithMetadata(event: PluginHookBeforeToolCallEvent): GuardEvent | null {
  const canonicalToolName = normalizeHookToolName(event.toolName);
  const metadata = TOOL_METADATA[canonicalToolName];
  if (!metadata) {
    return null;
  }

  if (metadata.kind === "command") {
    const command = firstString(event.params, metadata.commandPaths);
    if (!command) {
      return null;
    }
    const args = metadata.argsPaths ? firstString(event.params, metadata.argsPaths) : undefined;
    return { kind: "command", command, args };
  }

  if (metadata.kind === "file") {
    const filePath = firstString(event.params, metadata.pathPaths);
    if (!filePath) {
      return null;
    }
    return { kind: "file", action: metadata.action, path: filePath };
  }

  const url = firstString(event.params, metadata.urlPaths);
  if (!url) {
    return null;
  }
  return { kind: "url", url };
}
