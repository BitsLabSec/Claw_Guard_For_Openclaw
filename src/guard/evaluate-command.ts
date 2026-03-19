import type { ClawGuardConfig } from "../config/types.js";
import type { GuardEvent, GuardVerdict } from "./types.js";
import { anyMatch, buildCommandText, classifyInstructionReasons, matchUnsafeInstruction } from "./shared.js";

export function evaluateCommandEvent(
  cfg: ClawGuardConfig,
  event: Extract<GuardEvent, { kind: "command" }>,
): GuardVerdict | null {
  const instruction = buildCommandText(event.command, event.args);
  if (anyMatch(cfg.rules.allow.commands, instruction)) {
    return { decision: "allow", reasons: ["allowlist:command"] };
  }
  if (anyMatch(cfg.rules.deny.commands, instruction)) {
    return { decision: "block", reasons: ["denylist:command"] };
  }
  const reasons = matchUnsafeInstruction(instruction);
  const decision = classifyInstructionReasons(reasons);
  return decision ? { decision, reasons } : null;
}
