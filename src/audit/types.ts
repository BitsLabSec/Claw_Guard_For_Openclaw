import type { GuardEvent, GuardVerdict } from "../guard/types.js";
import type { SecurityPolicyRequest, SecurityPolicyResponse } from "../intel/types.js";
import type { HookDecisionRecord } from "../hooks/decision-log.js";

export type AuditEntry = {
  ts: string;
  event?: GuardEvent;
  verdict?: GuardVerdict;
  securityRequest?: SecurityPolicyRequest;
  securityResponse?: SecurityPolicyResponse | null;
  hookDecision?: HookDecisionRecord;
};

export type AuditWriter = {
  write: (entry: AuditEntry) => Promise<void>;
};
