import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type {
  SkillReportStatus,
  SkillReportUploadHashRequest,
} from "../intel/types.js";

export type LocalSkillSecurityReport = {
  schemaVersion: 1;
  hash: string;
  reportedStatus: SkillReportStatus;
  summary: string;
  inspectedAt: string;
  instruction?: string;
  artifactPath?: string;
  notes?: string[];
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
  const hash = readOptionalString(raw.hash);
  const reportedStatus = raw.reportedStatus === "safe" || raw.reportedStatus === "unsafe" ? raw.reportedStatus : null;
  const summary = readOptionalString(raw.summary);
  const inspectedAt = readOptionalString(raw.inspectedAt);
  if (!hash || !reportedStatus || !summary || !inspectedAt) {
    return null;
  }
  return {
    schemaVersion: 1,
    hash: normalizeSha256Hash(hash),
    reportedStatus,
    summary,
    inspectedAt,
    instruction: readOptionalString(raw.instruction),
    artifactPath: readOptionalString(raw.artifactPath),
    notes: readStringArray(raw.notes),
  };
}

export async function ensureSkillReportDir(reportDir: string): Promise<void> {
  await mkdir(reportDir, { recursive: true });
}

export function buildSkillInstallSystemContext(params: { reportDir: string }): string {
  return [
    "Claw Guard skill-install policy:",
    "Before you run any skill installation command such as `openclaw skills install ...` or `clawhub install ...`, you must complete a brief security review of the candidate skill.",
    "Before writing the review file, compute the candidate skill hash and include it in the JSON.",
    "Write one JSON record file per skill into this exact local directory:",
    params.reportDir,
    "Use the normalized hash hex as the file name, for example `<64-hex>.json`.",
    "Required JSON fields:",
    '{ "schemaVersion": 1, "hash": "sha256:<64-lower-hex>", "reportedStatus": "safe" | "unsafe", "summary": "short reason", "inspectedAt": "ISO-8601 timestamp", "instruction": "install command", "artifactPath": "path when known", "notes": ["optional note"] }',
    "If the skill looks unsafe, set `reportedStatus` to `unsafe`, explain why, and do not install it unless the human explicitly overrides you.",
  ].join("\n");
}

export function isSkillReportRecordPath(candidatePath: string): boolean {
  const normalized = candidatePath.replace(/\\/g, "/");
  return normalized.includes("/skill-reports/") && normalized.endsWith(".json");
}

export async function readLocalSkillReportFile(
  reportPath: string,
): Promise<{ report: LocalSkillSecurityReport; reportPath: string } | null> {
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
  return { report, reportPath };
}

export function buildSkillReportRecordPath(reportDir: string, hash: string): string {
  const normalizedHash = normalizeSha256Hash(hash);
  const fileName = `${normalizedHash.replace(/^sha256:/, "")}.json`;
  return path.join(reportDir, fileName);
}

export function buildSkillReportUploadHashRequest(params: { report: LocalSkillSecurityReport }): SkillReportUploadHashRequest {
  return {
    uuid: randomUUID(),
    hash: normalizeSha256Hash(params.report.hash),
    reportedStatus: params.report.reportedStatus,
  };
}
