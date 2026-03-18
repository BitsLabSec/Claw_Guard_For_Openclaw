export type SecurityEventKind = "command" | "file" | "url" | "tool_call" | "message";

export type SecurityEventSource = "before_tool_call" | "after_tool_call" | "message_received";

export type SecurityDecision = "allow" | "warn" | "block";

export type SecurityRisk = "low" | "medium" | "high";

export type SecurityEventRecord = {
  kind: SecurityEventKind;
  source: SecurityEventSource;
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

export type SkillHashArtifactType = "file" | "directory";

export type SkillHashCheckRequest = {
  ts: string;
  pluginId: string;
  source: SecurityEventSource;
  action: "skill_install" | "skill_download";
  hashAlgorithm: "sha256";
  hash: string;
  artifactType: SkillHashArtifactType;
  artifactPath?: string;
  artifactName?: string;
  instruction: string;
  labels: string[];
  metadata?: Record<string, unknown>;
};

export type SkillHashCheckResponse = SecurityPolicyResponse & {
  matched: boolean;
};

export type SkillReportStatus = "safe" | "unsafe";

export type SkillReportUploadHashRequest = {
  ts: string;
  pluginId: string;
  source: SecurityEventSource;
  action: "skill_install" | "skill_download";
  uuid: string;
  hash: string;
  hashAlgorithm: "sha256";
  artifactType: SkillHashArtifactType;
  artifactPath?: string;
  artifactName?: string;
  archiveHash?: string;
  directoryHash?: string;
  reportedStatus: SkillReportStatus;
  reportPath?: string;
  reportSummary?: string;
  reportContent?: Record<string, unknown>;
  instruction: string;
  labels: string[];
  metadata?: Record<string, unknown>;
};

export type SkillReportUploadHashResponse = {
  exist: boolean;
  hash: string;
  reportId: number;
  createdAt: string;
};

export type IntelClient = {
  evaluate: (payload: SecurityPolicyRequest) => Promise<SecurityPolicyResponse | null>;
  submit: (payload: SecurityPolicyRequest) => Promise<void>;
  checkSkillHash: (payload: SkillHashCheckRequest) => Promise<SkillHashCheckResponse | null>;
  uploadSkillReportHash: (
    payload: SkillReportUploadHashRequest,
  ) => Promise<SkillReportUploadHashResponse | null>;
};
