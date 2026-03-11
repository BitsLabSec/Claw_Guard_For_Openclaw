import type { ClawGuardConfig } from "../config/types.js";
import type { GuardEvent, GuardVerdict } from "./types.js";

function anyMatch(list: string[], candidate: string): boolean {
  const c = candidate.trim();
  if (!c) {
    return false;
  }
  return list.some((entry) => entry === "*" || entry.trim() === c);
}

export function evaluateEvent(cfg: ClawGuardConfig, event: GuardEvent): GuardVerdict {
  if (!cfg.enabled) {
    return { decision: "green", reasons: ["disabled"] };
  }

  if (event.kind === "command") {
    if (anyMatch(cfg.rules.allow.commands, event.command)) {
      return { decision: "green", reasons: ["allowlist:command"] };
    }
    if (anyMatch(cfg.rules.deny.commands, event.command)) {
      return { decision: "red", reasons: ["denylist:command"] };
    }
  }

  if (event.kind === "file") {
    if (anyMatch(cfg.rules.allow.paths, event.path)) {
      return { decision: "green", reasons: ["allowlist:path"] };
    }
    if (anyMatch(cfg.rules.deny.paths, event.path)) {
      return { decision: "red", reasons: ["denylist:path"] };
    }
  }

  if (event.kind === "url") {
    if (anyMatch(cfg.rules.allow.urls, event.url)) {
      return { decision: "green", reasons: ["allowlist:url"] };
    }
    if (anyMatch(cfg.rules.deny.urls, event.url)) {
      return { decision: "red", reasons: ["denylist:url"] };
    }
  }

  return { decision: "yellow", reasons: ["default"] };
}

