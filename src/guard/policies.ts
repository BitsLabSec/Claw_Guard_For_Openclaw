import type { ClawGuardConfig } from "../config/types.js";
import { evaluateCommandEvent } from "./evaluate-command.js";
import { evaluateFileEvent } from "./evaluate-file.js";
import { evaluateToolCallEvent } from "./evaluate-tool-call.js";
import { evaluateUrlEvent } from "./evaluate-url.js";
import type { GuardDetection, GuardPolicy, GuardVerdict } from "./types.js";

const POLICIES: GuardPolicy[] = [
  {
    name: "command-policy",
    appliesTo(detection) {
      return detection.subject === "command";
    },
    evaluate(cfg, detection) {
      return detection.subject === "command" ? evaluateCommandEvent(cfg, detection.event) : null;
    },
  },
  {
    name: "file-policy",
    appliesTo(detection) {
      return detection.subject === "file";
    },
    evaluate(cfg, detection) {
      return detection.subject === "file" ? evaluateFileEvent(cfg, detection.event) : null;
    },
  },
  {
    name: "url-policy",
    appliesTo(detection) {
      return detection.subject === "url";
    },
    evaluate(cfg, detection) {
      return detection.subject === "url" ? evaluateUrlEvent(cfg, detection.event) : null;
    },
  },
  {
    name: "tool-call-policy",
    appliesTo(detection) {
      return detection.subject === "tool_call";
    },
    evaluate(_cfg, detection) {
      return detection.subject === "tool_call" ? evaluateToolCallEvent(detection.event) : null;
    },
  },
];

// Evaluate matching policies in order and stop at the first concrete verdict.
export function evaluateDetection(
  cfg: ClawGuardConfig,
  detection: GuardDetection,
): GuardVerdict | null {
  for (const policy of POLICIES) {
    if (!policy.appliesTo(detection)) {
      continue;
    }
    const verdict = policy.evaluate(cfg, detection);
    if (verdict) {
      return verdict;
    }
  }
  return null;
}
