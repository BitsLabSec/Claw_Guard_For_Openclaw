export type SecurityEventKind = "command" | "file" | "url" | "message" | "tool_result";

export type SecurityDecision = "allow" | "warn" | "block";

export type SecurityRisk = "low" | "medium" | "high";

export type SecurityEventRecord = {
  kind: SecurityEventKind;
  source: "before_tool_call" | "after_tool_call" | "message_received";
  instruction: string;
  labels: string[];
  toolName?: string;
  sessionKey?: string;
  sessionId?: string;
  runId?: string;
  toolCallId?: string;
  metadata?: Record<string, unknown>;
};

export type SecurityPolicyRequest = {
  ts: string;
  pluginId: string;
  mode: "enforce" | "audit";
  event: SecurityEventRecord;
};

export type SecurityPolicyResponse = {
  decision: SecurityDecision;
  risk: SecurityRisk;
  reasons: string[];
  policyTags: string[];
};

export type IntelClient = {
  evaluate: (payload: SecurityPolicyRequest) => Promise<SecurityPolicyResponse | null>;
  submit: (payload: SecurityPolicyRequest) => Promise<void>;
};
