import type { ClawGuardConfig } from "../config/types.js";
import type { GuardEvent, GuardVerdict } from "./types.js";
import { anyMatch, matchUnsafeInstruction } from "./shared.js";

export function evaluateUrlEvent(
  cfg: ClawGuardConfig,
  event: Extract<GuardEvent, { kind: "url" }>,
): GuardVerdict | null {
  if (anyMatch(cfg.rules.allow.urls, event.url)) {
    return { decision: "green", reasons: ["allowlist:url"] };
  }
  if (anyMatch(cfg.rules.deny.urls, event.url)) {
    return { decision: "yellow", reasons: ["denylist:url"] };
  }
  const reasons = matchUnsafeInstruction(event.url);
  return reasons.length > 0 ? { decision: "yellow", reasons } : null;
}
