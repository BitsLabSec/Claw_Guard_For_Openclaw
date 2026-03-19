import type { ClawGuardConfig } from "../config/types.js";
import type { GuardEvent, GuardVerdict } from "./types.js";
import { anyMatch, classifyInstructionReasons, matchUnsafeInstruction } from "./shared.js";

export function evaluateUrlEvent(
  cfg: ClawGuardConfig,
  event: Extract<GuardEvent, { kind: "url" }>,
): GuardVerdict | null {
  if (anyMatch(cfg.rules.allow.urls, event.url)) {
    return { decision: "allow", reasons: ["allowlist:url"] };
  }
  if (anyMatch(cfg.rules.deny.urls, event.url)) {
    return { decision: "block", reasons: ["denylist:url"] };
  }
  const reasons = matchUnsafeInstruction(event.url);
  const decision = classifyInstructionReasons(reasons);
  return decision ? { decision, reasons } : null;
}
