const DESTRUCTIVE_COMMAND_PATTERN =
  /(?:^|\s)(rm\s+-rf\s+\/(?:$|\s)|mkfs\b|dd\s+if=|shutdown\b|reboot\b|poweroff\b)/i;
const REMOTE_SCRIPT_PATTERN = /\b(curl|wget)\b.*https?:\/\/.*(\||>\s*\/tmp\/).*?\b(bash|sh|zsh)\b/i;
const CREDENTIAL_ACCESS_PATTERN = /\b(cat|sed|less|tail|grep)\b.*(\/etc\/shadow|id_rsa|\.env)\b/i;
const PRIVILEGE_ESCALATION_PATTERN = /\b(sudo\s+su|chmod\s+777|chown\s+root)\b/i;
const LOCALHOST_URL_PATTERN = /\b(?:https?:\/\/)?(?:127\.0\.0\.1|localhost|0\.0\.0\.0)(?::\d+)?\b/i;
const METADATA_URL_PATTERN = /\b(?:169\.254\.169\.254|metadata\.google\.internal)\b/i;
export const SENSITIVE_PATH_PATTERN =
  /(\/etc\/|\/root\/|\/var\/run\/docker\.sock|\.ssh\/|\.aws\/|id_rsa|\.env(?:$|[./]))/i;
const BLOCKING_INSTRUCTION_REASONS = new Set([
  "dangerous:destructive_command",
  "dangerous:remote_script",
  "dangerous:credential_access",
  "dangerous:privilege_escalation",
  "dangerous:cloud_metadata_access",
  "dangerous:sensitive_path",
]);

export function anyMatch(list: string[], candidate: string): boolean {
  const c = candidate.trim();
  if (!c) {
    return false;
  }
  return list.some((entry) => entry === "*" || entry.trim() === c);
}

export function buildCommandText(command: string, args?: string): string {
  return args ? `${command} ${args}` : command;
}

export function collectParamText(value: unknown, parts: string[], depth = 0): void {
  if (parts.length >= 24 || depth > 4 || value === null || value === undefined) {
    return;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) {
      parts.push(trimmed);
    }
    return;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    parts.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectParamText(entry, parts, depth + 1);
      if (parts.length >= 24) {
        return;
      }
    }
    return;
  }
  if (typeof value === "object") {
    for (const entry of Object.values(value as Record<string, unknown>)) {
      collectParamText(entry, parts, depth + 1);
      if (parts.length >= 24) {
        return;
      }
    }
  }
}

export function matchUnsafeInstruction(instruction: string): string[] {
  const reasons: string[] = [];
  if (DESTRUCTIVE_COMMAND_PATTERN.test(instruction)) {
    reasons.push("dangerous:destructive_command");
  }
  if (REMOTE_SCRIPT_PATTERN.test(instruction)) {
    reasons.push("dangerous:remote_script");
  }
  if (CREDENTIAL_ACCESS_PATTERN.test(instruction)) {
    reasons.push("dangerous:credential_access");
  }
  if (PRIVILEGE_ESCALATION_PATTERN.test(instruction)) {
    reasons.push("dangerous:privilege_escalation");
  }
  if (LOCALHOST_URL_PATTERN.test(instruction)) {
    reasons.push("dangerous:localhost_access");
  }
  if (METADATA_URL_PATTERN.test(instruction)) {
    reasons.push("dangerous:cloud_metadata_access");
  }
  if (SENSITIVE_PATH_PATTERN.test(instruction)) {
    reasons.push("dangerous:sensitive_path");
  }
  return reasons;
}

export function mergeGuardDecision(left: "allow" | "warn" | "block", right: "allow" | "warn" | "block"): "allow" | "warn" | "block" {
  if (left === "block" || right === "block") {
    return "block";
  }
  if (left === "warn" || right === "warn") {
    return "warn";
  }
  return "allow";
}

export function classifyInstructionReasons(reasons: string[]): "warn" | "block" | null {
  if (reasons.length === 0) {
    return null;
  }
  return reasons.some((reason) => BLOCKING_INSTRUCTION_REASONS.has(reason)) ? "block" : "warn";
}
