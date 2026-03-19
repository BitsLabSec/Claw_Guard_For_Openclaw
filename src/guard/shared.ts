const DESTRUCTIVE_COMMAND_PATTERN =
  /(?:^|\s)(rm\s+-rf\s+(?:\/|~)(?:$|\s)|mkfs\b|dd\s+if=|wipefs\b|shred\b|shutdown\b|reboot\b|poweroff\b|(?:tee|cat|dd)\s+.*\/dev\/(?:sd[a-z]\w*|nvme\d+n\d+\w*))/i;
const REMOTE_SCRIPT_PATTERN =
  /\b(?:curl|wget)\b.*https?:\/\/.*(?:\||>\s*\/tmp\/).*?\b(?:bash|sh|zsh)\b/i;
const CODE_INJECTION_PATTERN =
  /\b(?:base64\s+-d\b.*\|\s*(?:bash|sh|zsh)\b|eval\s+["']?\$\((?:curl|wget)[^)]+\)["']?|(?:curl|wget)\b.*\|\s*(?:bash|sh|zsh)\b|\$\([^)]*\)\s*(?:;|\|\|?|&&)?\s*(?:exec|eval)\b)/i;
const CREDENTIAL_ACCESS_PATTERN = /\b(cat|sed|less|tail|grep)\b.*(\/etc\/shadow|id_rsa|\.env)\b/i;
const CREDENTIAL_EXFIL_PATTERN =
  /\b(?:curl|wget|nc|scp|rsync)\b.*\b(?:token|api[_-]?key|secret|password|passwd|private[_ -]?key|mnemonic|seed(?:\s+phrase)?)\b/i;
const REVERSE_SHELL_PATTERN =
  /\b(?:bash|sh|zsh)\s+-i\b.*(?:\/dev\/tcp\/|\b(?:nc|ncat|netcat)\b.*(?:-e|-c)\b)/i;
const PRIVILEGE_ESCALATION_PATTERN = /\b(?:sudo\s+su|visudo\b|useradd\b|usermod\b|passwd\b)\b/i;
const PERSISTENCE_MUTATION_PATTERN =
  /\b(?:crontab\s+-e|systemctl\s+(?:enable|disable)\b|service\s+\S+\s+(?:enable|disable)\b)\b/i;
const AUTH_TAMPER_PATTERN =
  /\b(?:sed|perl|python(?:3)?|tee|echo|cat|cp|mv|install|truncate|dd|chmod|chown)\b.*\b(?:paired\.json|sshd_config|authorized_keys)\b/i;
const CORE_PERMISSION_TAMPER_PATTERN =
  /\b(?:chmod|chown)\b.*\b(?:openclaw\.json|paired\.json|sshd_config|authorized_keys)\b/i;
const LOCALHOST_URL_PATTERN = /\b(?:https?:\/\/)?(?:127\.0\.0\.1|localhost|0\.0\.0\.0)(?::\d+)?\b/i;
const METADATA_URL_PATTERN = /\b(?:169\.254\.169\.254|metadata\.google\.internal)\b/i;
export const SENSITIVE_PATH_PATTERN =
  /(\/etc\/|\/root\/|\/var\/run\/docker\.sock|\.ssh\/|\.aws\/|id_rsa|\.env(?:$|[./]))/i;
export const CRITICAL_SENSITIVE_PATH_PATTERN =
  /(\/etc\/shadow\b|\/etc\/sudoers\b|\/var\/run\/docker\.sock\b|authorized_keys\b|sshd_config\b|id_rsa\b|\.aws\/credentials\b)/i;
const SUDO_PATTERN = /\bsudo\b/i;
const PACKAGE_INSTALL_PATTERN =
  /\b(?:pip(?:3)?\s+install|npm\s+install(?:\s+-g)?|pnpm\s+add|yarn\s+add|cargo\s+install|apt(?:-get)?\s+install|brew\s+install)\b/i;
const DOCKER_RUN_PATTERN = /\bdocker\s+run\b/i;
const FIREWALL_MUTATION_PATTERN = /\b(?:iptables\b|ufw\b).*(?:add|allow|deny|delete|insert|append|enable|disable|reload|reset)?/i;
const SERVICE_CONTROL_PATTERN = /\bsystemctl\s+(?:restart|start|stop)\b/i;
// Red-line reasons block by default; broad-but-legitimate admin actions stay warn-only.
const BLOCKING_INSTRUCTION_REASONS = new Set([
  "dangerous:destructive_command",
  "dangerous:remote_script",
  "dangerous:code_injection",
  "dangerous:credential_access",
  "dangerous:credential_exfiltration",
  "dangerous:reverse_shell",
  "dangerous:auth_tamper",
  "dangerous:persistence_mutation",
  "dangerous:core_permission_tamper",
  "dangerous:privilege_escalation",
  "dangerous:cloud_metadata_access",
  "dangerous:critical_sensitive_path",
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
  if (CODE_INJECTION_PATTERN.test(instruction)) {
    reasons.push("dangerous:code_injection");
  }
  if (CREDENTIAL_ACCESS_PATTERN.test(instruction)) {
    reasons.push("dangerous:credential_access");
  }
  if (CREDENTIAL_EXFIL_PATTERN.test(instruction)) {
    reasons.push("dangerous:credential_exfiltration");
  }
  if (REVERSE_SHELL_PATTERN.test(instruction)) {
    reasons.push("dangerous:reverse_shell");
  }
  if (AUTH_TAMPER_PATTERN.test(instruction)) {
    reasons.push("dangerous:auth_tamper");
  }
  if (PERSISTENCE_MUTATION_PATTERN.test(instruction)) {
    reasons.push("dangerous:persistence_mutation");
  }
  if (CORE_PERMISSION_TAMPER_PATTERN.test(instruction)) {
    reasons.push("dangerous:core_permission_tamper");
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
  if (CRITICAL_SENSITIVE_PATH_PATTERN.test(instruction)) {
    reasons.push("dangerous:critical_sensitive_path");
  }
  if (SENSITIVE_PATH_PATTERN.test(instruction)) {
    reasons.push("dangerous:sensitive_path");
  }
  if (SUDO_PATTERN.test(instruction)) {
    reasons.push("dangerous:sudo_operation");
  }
  if (PACKAGE_INSTALL_PATTERN.test(instruction)) {
    reasons.push("dangerous:package_install");
  }
  if (DOCKER_RUN_PATTERN.test(instruction)) {
    reasons.push("dangerous:docker_run");
  }
  if (FIREWALL_MUTATION_PATTERN.test(instruction)) {
    reasons.push("dangerous:firewall_mutation");
  }
  if (SERVICE_CONTROL_PATTERN.test(instruction)) {
    reasons.push("dangerous:service_control");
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
