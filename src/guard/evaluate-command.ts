import type { ClawGuardConfig } from "../config/types.js";
import type { GuardEvent, GuardVerdict } from "./types.js";
import { anyMatch, buildCommandText, matchUnsafeInstruction } from "./shared.js";

export function evaluateCommandEvent(
  cfg: ClawGuardConfig,
  event: Extract<GuardEvent, { kind: "command" }>,
): GuardVerdict | null {
  const instruction = buildCommandText(event.command, event.args);
  if (anyMatch(cfg.rules.allow.commands, event.command)) {
    return { decision: "green", reasons: ["allowlist:command"] };
  }
  if (anyMatch(cfg.rules.deny.commands, event.command)) {
    return { decision: "yellow", reasons: ["denylist:command"] };
  }
  const reasons = matchUnsafeInstruction(instruction);
  return reasons.length > 0 ? { decision: "yellow", reasons } : null;
}
