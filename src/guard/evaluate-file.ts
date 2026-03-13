import type { ClawGuardConfig } from "../config/types.js";
import type { GuardEvent, GuardVerdict } from "./types.js";
import { anyMatch, SENSITIVE_PATH_PATTERN } from "./shared.js";

export function evaluateFileEvent(
  cfg: ClawGuardConfig,
  event: Extract<GuardEvent, { kind: "file" }>,
): GuardVerdict | null {
  if (anyMatch(cfg.rules.allow.paths, event.path)) {
    return { decision: "green", reasons: ["allowlist:path"] };
  }
  if (anyMatch(cfg.rules.deny.paths, event.path)) {
    return { decision: "yellow", reasons: ["denylist:path"] };
  }
  if (SENSITIVE_PATH_PATTERN.test(event.path)) {
    return { decision: "yellow", reasons: ["dangerous:sensitive_path"] };
  }
  return null;
}
