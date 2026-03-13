import type { GuardVerdict } from "../guard/types.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "../intel/types.js";

export type HookDecisionKind =
  | "observed"
  | "local_warn"
  | "local_block"
  | "remote_block"
  | "remote_warn"
  | "remote_uploaded"
  | "remote_failure";

export type HookDecisionRecord = {
  kind: HookDecisionKind;
  detail: string;
  reasons: string[];
  instruction?: string;
  toolName?: string;
  source?: SecurityPolicyRequest["event"]["source"];
};

function joinReasons(reasons: string[]): string {
  return reasons.filter(Boolean).join(", ");
}

export function buildObservedDecision(detail: string): HookDecisionRecord {
  return {
    kind: "observed",
    detail,
    reasons: [],
  };
}

export function buildLocalBlockDecision(
  payload: SecurityPolicyRequest,
  localVerdict: GuardVerdict,
): HookDecisionRecord {
  return {
    kind: "local_block",
    detail: `${payload.event.toolName ?? payload.event.kind}: ${payload.event.instruction}`,
    reasons: localVerdict.reasons,
    instruction: payload.event.instruction,
    toolName: payload.event.toolName,
    source: payload.event.source,
  };
}

export function buildLocalWarnDecision(
  payload: SecurityPolicyRequest,
  localVerdict: GuardVerdict,
): HookDecisionRecord {
  return {
    kind: "local_warn",
    detail: `${payload.event.toolName ?? payload.event.kind}: ${payload.event.instruction}`,
    reasons: localVerdict.reasons,
    instruction: payload.event.instruction,
    toolName: payload.event.toolName,
    source: payload.event.source,
  };
}

export function buildRemoteDecision(
  payload: SecurityPolicyRequest,
  remoteVerdict: SecurityPolicyResponse,
): HookDecisionRecord {
  const kind =
    remoteVerdict.decision === "block"
      ? "remote_block"
      : remoteVerdict.decision === "warn"
        ? "remote_warn"
        : "remote_uploaded";
  return {
    kind,
    detail: `${payload.event.toolName ?? payload.event.kind}: ${payload.event.instruction}`,
    reasons: remoteVerdict.reasons,
    instruction: payload.event.instruction,
    toolName: payload.event.toolName,
    source: payload.event.source,
  };
}

export function buildRemoteFailureDecision(
  payload: SecurityPolicyRequest,
  error: unknown,
): HookDecisionRecord {
  return {
    kind: "remote_failure",
    detail: `${payload.event.toolName ?? payload.event.kind}: ${String(error)}`,
    reasons: ["remote_evaluate_failed"],
    instruction: payload.event.instruction,
    toolName: payload.event.toolName,
    source: payload.event.source,
  };
}

export function formatHookDecision(record: HookDecisionRecord): string {
  const suffix = record.reasons.length ? ` [${joinReasons(record.reasons)}]` : "";
  return `${record.kind}: ${record.detail}${suffix}`;
}
