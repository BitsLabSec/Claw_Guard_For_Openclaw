import type { ClawGuardConfig } from "../config/types.js";
import type { GuardEvent, GuardVerdict } from "./types.js";
import { anyMatch, CRITICAL_SENSITIVE_PATH_PATTERN, SENSITIVE_PATH_PATTERN } from "./shared.js";

export function evaluateFileEvent(
  cfg: ClawGuardConfig,
  event: Extract<GuardEvent, { kind: "file" }>,
): GuardVerdict | null {
  if (anyMatch(cfg.rules.allow.paths, event.path)) {
    return { decision: "allow", reasons: ["allowlist:path"] };
  }
  if (anyMatch(cfg.rules.deny.paths, event.path)) {
    return { decision: "block", reasons: ["denylist:path"] };
  }
  if (CRITICAL_SENSITIVE_PATH_PATTERN.test(event.path)) {
    return {
      decision: event.action === "read" ? "warn" : "block",
      reasons: ["dangerous:critical_sensitive_path"],
    };
  }
  if (SENSITIVE_PATH_PATTERN.test(event.path)) {
    return {
      decision: event.action === "read" ? "warn" : "block",
      reasons: ["dangerous:sensitive_path"],
    };
  }
  return null;
}
