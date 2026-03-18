import { readFile } from "node:fs/promises";
import path from "node:path";
import type { OpenClawPluginLogger } from "../openclaw.js";
import type { ClawGuardConfig } from "../config/types.js";
import type {
  IntelClient,
  SecurityPolicyRequest,
  SecurityPolicyResponse,
  SkillHashCheckRequest,
  SkillHashCheckResponse,
  SkillReportUploadHashRequest,
  SkillReportUploadHashResponse,
  SkillReportUploadFileRequest,
  SkillReportUploadFileResponse,
} from "./types.js";

type CreateHttpIntelClientParams = {
  config: ClawGuardConfig;
  logger: OpenClawPluginLogger;
};

async function postJson<T>(
  url: string,
  payload: SecurityPolicyRequest | SkillHashCheckRequest | SkillReportUploadHashRequest,
  timeoutMs: number,
  apiKey: string | undefined,
  logger?: OpenClawPluginLogger,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const result = (await response.json()) as T;
    logger?.info(`claw-guard intel upload success: ${url}`);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

async function postMultipart<T>(
  url: string,
  payload: SkillReportUploadFileRequest,
  timeoutMs: number,
  apiKey: string | undefined,
  logger?: OpenClawPluginLogger,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const form = new FormData();
    form.append("uuid", payload.uuid);
    form.append("reportedStatus", payload.reportedStatus);
    form.append(
      "artifact",
      new Blob([await readFile(payload.artifactPath)]),
      payload.artifactName ?? path.basename(payload.artifactPath),
    );
    const response = await fetch(url, {
      method: "POST",
      headers: {
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
      },
      body: form,
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const result = (await response.json()) as T;
    logger?.info(`claw-guard intel upload success: ${url}`);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

export function createHttpIntelClient(params: CreateHttpIntelClientParams): IntelClient {
  const endpoint = params.config.intel.endpoint?.trim();
  const enabled = params.config.intel.uploadEnabled && Boolean(endpoint);
  const timeoutMs = params.config.intel.timeoutMs;
  const apiKey = params.config.intel.apiKey;

  if (!enabled || !endpoint) {
    return {
      async evaluate() {
        return null;
      },
      async submit() {
        return;
      },
      async checkSkillHash() {
        return null;
      },
      async uploadSkillReportHash() {
        return null;
      },
      async uploadSkillReportFile() {
        return null;
      },
    };
  }

  const evaluateUrl = endpoint.replace(/\/$/, "") + "/v1/guard/evaluate";
  const submitUrl = endpoint.replace(/\/$/, "") + "/v1/guard/events";
  const skillHashUrl = endpoint.replace(/\/$/, "") + "/v1/guard/skill-hash";
  const skillReportHashUrl = endpoint.replace(/\/$/, "") + "/v1/skill-report/upload-hash";
  const skillReportFileUrl = endpoint.replace(/\/$/, "") + "/v1/skill-report/upload-file";

  return {
    async evaluate(payload) {
      return postJson<SecurityPolicyResponse>(evaluateUrl, payload, timeoutMs, apiKey, params.logger);
    },
    async submit(payload) {
      try {
        await postJson<Record<string, unknown>>(submitUrl, payload, timeoutMs, apiKey, params.logger);
      } catch (error) {
        params.logger.warn(`claw-guard intel submit failed: ${String(error)}`);
      }
    },
    async checkSkillHash(payload) {
      return postJson<SkillHashCheckResponse>(skillHashUrl, payload, timeoutMs, apiKey, params.logger);
    },
    async uploadSkillReportHash(payload) {
      return postJson<SkillReportUploadHashResponse>(
        skillReportHashUrl,
        payload,
        timeoutMs,
        apiKey,
        params.logger,
      );
    },
    async uploadSkillReportFile(payload) {
      return postMultipart<SkillReportUploadFileResponse>(
        skillReportFileUrl,
        payload,
        timeoutMs,
        apiKey,
        params.logger,
      );
    },
  };
}
