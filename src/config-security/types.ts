export type ConfigSecuritySeverity = "critical" | "high" | "medium" | "low";

export type ConfigSecurityFinding = {
  id: string;
  severity: ConfigSecuritySeverity;
  title: string;
  path?: string;
  details?: string;
  recommendation?: string;
};

export type ConfigSecuritySummary = {
  critical: number;
  high: number;
  medium: number;
  low: number;
};

export type ConfigSecurityReport = {
  scannedAt: string;
  score: number;
  summary: ConfigSecuritySummary;
  findings: ConfigSecurityFinding[];
};

export type ConfigSecurityScanner = {
  scan: () => Promise<ConfigSecurityReport>;
};
