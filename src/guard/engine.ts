import type { ClawGuardConfig } from "../config/types.js";
import { evaluateCommandEvent } from "./evaluate-command.js";
import { evaluateFileEvent } from "./evaluate-file.js";
import { evaluateToolCallEvent } from "./evaluate-tool-call.js";
import { evaluateUrlEvent } from "./evaluate-url.js";
import type { GuardEvent, GuardVerdict } from "./types.js";

export function evaluateEvent(cfg: ClawGuardConfig, event: GuardEvent): GuardVerdict {
  if (!cfg.enabled) {
    return { decision: "green", reasons: ["disabled"] };
  }

  if (event.kind === "command") {
    return evaluateCommandEvent(cfg, event) ?? { decision: "yellow", reasons: ["default"] };
  }

  if (event.kind === "file") {
    return evaluateFileEvent(cfg, event) ?? { decision: "yellow", reasons: ["default"] };
  }

  if (event.kind === "url") {
    return evaluateUrlEvent(cfg, event) ?? { decision: "yellow", reasons: ["default"] };
  }

  if (event.kind === "tool_call") {
    return evaluateToolCallEvent(event) ?? { decision: "yellow", reasons: ["default"] };
  }

  return { decision: "yellow", reasons: ["default"] };
}
