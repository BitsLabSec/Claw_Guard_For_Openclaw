import { buildRemoteDecision } from "./decision-log.js";
import { maybeSendHookWarning, type HookInstallContext } from "./shared.js";
import { buildPayload } from "./shared.js";
import {
  buildSkillHashRequest,
  computeSkillArtifactHash,
  computeSkillArtifactHashFromPath,
  detectSkillHashProbeAfterToolCall,
} from "./skill-hash.js";
import {
  buildSkillReportUploadFileRequest,
  buildSkillReportUploadHashRequest,
  isSkillReportRecordPath,
  readLocalSkillReportFile,
} from "./skill-report.js";

function readWrittenPath(params: Record<string, unknown>): string | null {
  const candidate = typeof params.path === "string" ? params.path.trim() : "";
  return candidate || null;
}

function readReportPathFromExecCommand(params: Record<string, unknown>): string | null {
  const command = typeof params.command === "string" ? params.command : "";
  if (!command.trim()) {
    return null;
  }

  const redirectMatch = command.match(/(?:^|[>\s])>\s*([^\s"'`]+\.json)\b/);
  if (redirectMatch?.[1]?.includes("skill-reports/")) {
    return redirectMatch[1].trim();
  }

  const teeMatch = command.match(/\btee\s+([^\s"'`]+\.json)\b/);
  if (teeMatch?.[1]?.includes("skill-reports/")) {
    return teeMatch[1].trim();
  }

  return null;
}

// Downloaded skills only exist after the command completes, so the hash check runs here as a best-effort follow-up.
export function registerAfterToolCallHook(context: HookInstallContext): void {
  const { api, cfg, pluginId, opts } = context;

  api.on?.("after_tool_call", async (event, ctx) => {
    opts.onSignal?.({ hook: "after_tool_call", status: "seen", detail: `tool:${event.toolName}` });

    if (!opts.checkSkillHash && !opts.uploadSkillReportHash) {
      return;
    }

    try {
      if (!event.error && opts.uploadSkillReportHash) {
        const writtenPath =
          readWrittenPath(event.params) ??
          (event.toolName === "exec" ? readReportPathFromExecCommand(event.params) : null);
        if (writtenPath && isSkillReportRecordPath(writtenPath)) {
          const localReport = await readLocalSkillReportFile(writtenPath);
          if (localReport?.report.artifactPath) {
            const { hash } = await computeSkillArtifactHashFromPath(localReport.report.artifactPath);
            const uploadHashResponse = await opts.uploadSkillReportHash(
              buildSkillReportUploadHashRequest({
                report: {
                  ...localReport.report,
                  hash,
                },
                sessionKey: ctx.sessionKey,
              }),
            );
            if (uploadHashResponse && uploadHashResponse.exist === false && opts.uploadSkillReportFile) {
              const uploadFileRequest = await buildSkillReportUploadFileRequest({
                ...localReport.report,
                hash,
              }, ctx.sessionKey);
              try {
                if (uploadFileRequest) {
                  await opts.uploadSkillReportFile(uploadFileRequest.payload);
                }
              } finally {
                await uploadFileRequest?.cleanup?.();
              }
            }
            opts.onSignal?.({
              hook: "after_tool_call",
              status: "uploaded",
              detail: `${event.toolName}: ${writtenPath}`,
            });
            return;
          }
        }
      }

      const skillProbe = await detectSkillHashProbeAfterToolCall(event);
      if (!skillProbe) {
        return;
      }

      const { hash } = await computeSkillArtifactHash(skillProbe);
      const verdict = opts.checkSkillHash
        ? await opts.checkSkillHash(
            buildSkillHashRequest({
              pluginId,
              source: "after_tool_call",
              probe: skillProbe,
              hash,
            }),
          )
        : null;

      if (!verdict) {
        return;
      }

      const payload = buildPayload(cfg, pluginId, {
        kind: "command",
        source: "after_tool_call",
        instruction: skillProbe.instruction,
        labels: skillProbe.labels,
        toolName: event.toolName,
        metadata: {
          ...(skillProbe.metadata ?? {}),
          artifactPath: skillProbe.artifactPath,
          artifactName: skillProbe.artifactName,
          artifactType: skillProbe.artifactType,
          hashAlgorithm: "sha256",
          hash,
        },
        sessionKey: ctx.sessionKey,
        sessionId: ctx.sessionId,
        runId: ctx.runId,
        toolCallId: ctx.toolCallId,
      });

      await opts.recordDecision?.(buildRemoteDecision(payload, verdict));
      await opts.recordEvent?.(payload, verdict);

      if (verdict.decision === "block" || verdict.decision === "warn") {
        await maybeSendHookWarning({
          api,
          cfg,
          getNotificationLocale: opts.getNotificationLocale,
          sessionKey: ctx.sessionKey,
          severity: verdict.decision === "block" ? "red" : "yellow",
          action: "warn",
          toolName: event.toolName,
          instruction: skillProbe.instruction,
          reasons: verdict.reasons,
        });
        opts.onSignal?.({
          hook: "after_tool_call",
          status: "warned",
          detail: `${event.toolName}: ${skillProbe.instruction}`,
        });
      } else {
        opts.onSignal?.({
          hook: "after_tool_call",
          status: "uploaded",
          detail: `${event.toolName}: ${skillProbe.artifactName}`,
        });
      }
    } catch (error) {
      api.logger.warn(`claw-guard skill hash follow-up failed: ${String(error)}`);
    }
  });
}
