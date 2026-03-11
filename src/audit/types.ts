import type { GuardEvent, GuardVerdict } from "../guard/types.js";

export type AuditEntry = {
  ts: string;
  event: GuardEvent;
  verdict: GuardVerdict;
};

export type AuditWriter = {
  write: (entry: AuditEntry) => Promise<void>;
};

