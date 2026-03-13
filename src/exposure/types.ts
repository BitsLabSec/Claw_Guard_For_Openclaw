export type ExposureFinding = {
  id: string;
  layer: "config" | "runtime" | "external";
  severity: "low" | "medium" | "high";
  title: string;
  details?: string;
};

export type ExposureScanMode = "quick" | "standard" | "strict";
export type ExposureStatus = "safe" | "risk" | "exposed" | "unknown";

export type ExposureSummary = {
  high: number;
  medium: number;
  low: number;
};

export type ExposureReport = {
  scannedAt: string;
  mode: ExposureScanMode;
  status: ExposureStatus;
  confidence: number;
  summary: ExposureSummary;
  findings: ExposureFinding[];
  recommendations: string[];
};

export type ExposureScanOptions = {
  mode?: ExposureScanMode;
  timeoutMs?: number;
};

export type ExposureScanner = {
  scan: (options?: ExposureScanOptions) => Promise<ExposureReport>;
};
