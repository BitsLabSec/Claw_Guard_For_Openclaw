import type { GuardEvent, GuardVerdict } from "../guard/types.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "../intel/types.js";
import type { HookDecisionRecord } from "../hooks/decision-log.js";

export type LocalVerdictAuditEntry = {
  type: "local_verdict";
  ts: string;
  event: GuardEvent;
  verdict: GuardVerdict;
};

export type RemoteEvaluationAuditEntry = {
  type: "remote_evaluation";
  ts: string;
  securityRequest: SecurityPolicyRequest;
  securityResponse: SecurityPolicyResponse | null;
};

export type HookDecisionAuditEntry = {
  type: "hook_decision";
  ts: string;
  hookDecision: HookDecisionRecord;
};

// Legacy entries remain readable so existing audit.jsonl files still work after the rename.
export type LegacyAuditEntry = {
  ts: string;
  event?: GuardEvent;
  verdict?: GuardVerdict;
  securityRequest?: SecurityPolicyRequest;
  securityResponse?: SecurityPolicyResponse | null;
  hookDecision?: HookDecisionRecord;
};

export type AuditEntry =
  | LocalVerdictAuditEntry
  | RemoteEvaluationAuditEntry
  | HookDecisionAuditEntry
  | LegacyAuditEntry;

export type AuditWriter = {
  write: (entry: AuditEntry) => Promise<void>;
};
