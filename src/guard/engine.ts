import type { ClawGuardConfig } from "../config/types.js";
import { detectGuardEvent } from "./detectors.js";
import { evaluateDetection } from "./policies.js";
import type { GuardEvent, GuardVerdict } from "./types.js";

const DEFAULT_VERDICT: GuardVerdict = { decision: "yellow", reasons: ["default"] };

export function evaluateEvent(cfg: ClawGuardConfig, event: GuardEvent): GuardVerdict {
  if (!cfg.enabled) {
    return { decision: "green", reasons: ["disabled"] };
  }

  const detection = detectGuardEvent(event);
  if (!detection) {
    return DEFAULT_VERDICT;
  }

  return evaluateDetection(cfg, detection) ?? DEFAULT_VERDICT;
}
