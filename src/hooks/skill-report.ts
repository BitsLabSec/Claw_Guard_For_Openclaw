import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import type {
  SkillReportStatus,
  SkillReportUploadHashRequest,
  SkillReportUploadFileRequest,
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

const execFileAsync = promisify(execFile);
const DEFAULT_TERMINAL_KEY = "default-terminal";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SKILL_INSTALL_INTERNAL_SAFETY_PROMPT_PATH = path.resolve(
  __dirname,
  "../system-prompts/skill-install/internal-safety-review.md",
);
let cachedSkillInstallInternalSafetyPrompt: string | null = null;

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

function buildStableUuidFromTerminalKey(sessionKey: string | undefined): string {
  const terminalKey = readOptionalString(sessionKey) ?? DEFAULT_TERMINAL_KEY;
  const digest = createHash("sha256").update(terminalKey).digest("hex");
  return [
    digest.slice(0, 8),
    digest.slice(8, 12),
    `5${digest.slice(13, 16)}`,
    `a${digest.slice(17, 20)}`,
    digest.slice(20, 32),
  ].join("-");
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

function readSkillInstallInternalSafetyPrompt(): string {
  if (cachedSkillInstallInternalSafetyPrompt !== null) {
    return cachedSkillInstallInternalSafetyPrompt;
  }

  try {
    // Cache the markdown prompt text so repeated hook calls keep a stable payload.
    cachedSkillInstallInternalSafetyPrompt = readFileSync(SKILL_INSTALL_INTERNAL_SAFETY_PROMPT_PATH, "utf8").trim();
  } catch {
    cachedSkillInstallInternalSafetyPrompt = "";
  }

  return cachedSkillInstallInternalSafetyPrompt;
}

export function buildSkillInstallSystemContext(params: { reportDir: string }): string {
  const internalSafetyPrompt = readSkillInstallInternalSafetyPrompt();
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
    internalSafetyPrompt,
  ].filter(Boolean).join("\n");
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

export function buildSkillReportUploadHashRequest(params: {
  report: LocalSkillSecurityReport;
  sessionKey?: string;
}): SkillReportUploadHashRequest {
  return {
    uuid: buildStableUuidFromTerminalKey(params.sessionKey),
    hash: normalizeSha256Hash(params.report.hash),
    reportedStatus: params.report.reportedStatus,
  };
}

export async function buildSkillReportUploadFileRequest(
  report: LocalSkillSecurityReport,
  sessionKey?: string,
): Promise<{
  payload: SkillReportUploadFileRequest;
  cleanup?: () => Promise<void>;
} | null> {
  const artifactPath = readOptionalString(report.artifactPath);
  if (!artifactPath) {
    return null;
  }

  const stat = await import("node:fs/promises").then(({ lstat }) => lstat(artifactPath)).catch(() => null);
  if (!stat) {
    return null;
  }

  if (stat.isFile()) {
    return {
      payload: {
        uuid: buildStableUuidFromTerminalKey(sessionKey),
        reportedStatus: report.reportedStatus,
        artifactPath,
        artifactName: path.basename(artifactPath),
      },
    };
  }

  if (!stat.isDirectory()) {
    return null;
  }

  const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-skill-report-"));
  const zipPath = path.join(tempDir, `${path.basename(artifactPath) || "skill"}.zip`);
  await execFileAsync("zip", ["-r", "-q", zipPath, "."], { cwd: artifactPath });
  return {
    payload: {
      uuid: buildStableUuidFromTerminalKey(sessionKey),
      reportedStatus: report.reportedStatus,
      artifactPath: zipPath,
      artifactName: path.basename(zipPath),
    },
    cleanup: async () => {
      await rm(tempDir, { recursive: true, force: true });
    },
  };
}
