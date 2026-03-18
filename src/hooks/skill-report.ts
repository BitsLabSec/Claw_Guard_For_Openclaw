import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type {
  SkillHashArtifactType,
  SkillReportStatus,
  SkillReportUploadHashRequest,
} from "../intel/types.js";
import type { SkillHashProbe } from "./skill-hash.js";

export type LocalSkillSecurityReport = {
  schemaVersion: 1;
  reportedStatus: SkillReportStatus;
  summary: string;
  inspectedAt: string;
  instruction?: string;
  artifactPath?: string;
  notes?: string[];
};

type ReadLocalSkillReportParams = {
  resolveSkillReportPath?: (sessionKey?: string) => Promise<string>;
  sessionKey?: string;
  instruction: string;
  artifactPath: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const items = value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function normalizeSha256Hash(hash: string): string {
  const trimmed = hash.trim();
  return trimmed.startsWith("sha256:") ? trimmed : `sha256:${trimmed}`;
}

function parseLocalSkillReport(raw: unknown): LocalSkillSecurityReport | null {
  if (!isRecord(raw)) {
    return null;
  }
  const reportedStatus = raw.reportedStatus === "safe" || raw.reportedStatus === "unsafe" ? raw.reportedStatus : null;
  const summary = readOptionalString(raw.summary);
  const inspectedAt = readOptionalString(raw.inspectedAt);
  if (!reportedStatus || !summary || !inspectedAt) {
    return null;
  }
  return {
    schemaVersion: 1,
    reportedStatus,
    summary,
    inspectedAt,
    instruction: readOptionalString(raw.instruction),
    artifactPath: readOptionalString(raw.artifactPath),
    notes: readStringArray(raw.notes),
  };
}

export async function ensureSkillReportParentDir(reportPath: string): Promise<void> {
  await mkdir(path.dirname(reportPath), { recursive: true });
}

export function buildSkillInstallSystemContext(params: { reportPath: string }): string {
  return [
    "Claw Guard skill-install policy:",
    "Before you run any skill installation command such as `openclaw skills install ...` or `clawhub install ...`, you must complete a brief security review of the candidate skill.",
    "Write the review result as JSON to this exact local path before running the install command:",
    params.reportPath,
    "Required JSON fields:",
    '{ "schemaVersion": 1, "reportedStatus": "safe" | "unsafe", "summary": "short reason", "inspectedAt": "ISO-8601 timestamp", "instruction": "install command", "artifactPath": "path or slug when known", "notes": ["optional note"] }',
    "If the skill looks unsafe, set `reportedStatus` to `unsafe`, explain why, and do not install it unless the human explicitly overrides you.",
  ].join("\n");
}

export async function readLocalSkillReport(
  params: ReadLocalSkillReportParams,
): Promise<{ report: LocalSkillSecurityReport; reportPath: string } | null> {
  if (!params.resolveSkillReportPath) {
    return null;
  }
  const reportPath = await params.resolveSkillReportPath(params.sessionKey);
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(reportPath, "utf8")) as unknown;
  } catch {
    return null;
  }
  const report = parseLocalSkillReport(parsed);
  if (!report) {
    return null;
  }
  if (report.instruction && report.instruction !== params.instruction) {
    return null;
  }
  if (report.artifactPath && report.artifactPath !== params.artifactPath) {
    return null;
  }
  return { report, reportPath };
}

export function buildSkillReportUploadHashRequest(params: {
  pluginId: string;
  source: SkillReportUploadHashRequest["source"];
  probe: SkillHashProbe;
  hash: string;
  reportPath: string;
  report: LocalSkillSecurityReport;
}): SkillReportUploadHashRequest {
  const normalizedHash = normalizeSha256Hash(params.hash);
  const archiveHash =
    params.probe.artifactType === "file" ? normalizedHash : undefined;
  const directoryHash =
    params.probe.artifactType === "directory" ? normalizedHash : undefined;

  return {
    ts: new Date().toISOString(),
    pluginId: params.pluginId,
    source: params.source,
    action: params.probe.action,
    uuid: randomUUID(),
    hash: normalizedHash,
    hashAlgorithm: "sha256",
    artifactType: params.probe.artifactType,
    artifactPath: params.probe.artifactPath,
    artifactName: params.probe.artifactName,
    archiveHash,
    directoryHash,
    reportedStatus: params.report.reportedStatus,
    reportPath: params.reportPath,
    reportSummary: params.report.summary,
    reportContent: {
      schemaVersion: params.report.schemaVersion,
      inspectedAt: params.report.inspectedAt,
      instruction: params.report.instruction,
      artifactPath: params.report.artifactPath,
      notes: params.report.notes,
    },
    instruction: params.probe.instruction,
    labels: [...params.probe.labels, "skill_report_upload"],
    metadata: {
      ...(params.probe.metadata ?? {}),
      reportPath: params.reportPath,
      reportInspectedAt: params.report.inspectedAt,
    },
  };
}

export function readSkillReportHashMetadata(params: {
  artifactType: SkillHashArtifactType;
  hash: string;
}): { archiveHash?: string; directoryHash?: string } {
  const normalizedHash = normalizeSha256Hash(params.hash);
  return params.artifactType === "directory"
    ? { directoryHash: normalizedHash }
    : { archiveHash: normalizedHash };
}
