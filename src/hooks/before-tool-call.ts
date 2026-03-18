import { evaluateEvent } from "../guard/engine.js";
import {
  buildLocalBlockDecision,
  buildLocalWarnDecision,
  buildObservedDecision,
  buildRemoteDecision,
  buildRemoteFailureDecision,
} from "./decision-log.js";
import { buildSecurityEventFromBeforeToolCall } from "./security-event.js";
import {
  blockResult,
  buildPayload,
  formatReasons,
  isMeaningfulLocalWarning,
  maybeSendHookWarning,
  shouldFailClosed,
  type HookInstallContext,
} from "./shared.js";
import { buildSkillHashRequest, computeSkillArtifactHash, detectSkillHashProbeBeforeToolCall } from "./skill-hash.js";
import { buildSkillReportUploadHashRequest, readLocalSkillReport } from "./skill-report.js";
import type { SecurityPolicyResponse } from "../intel/types.js";

function mergeRemoteVerdicts(
  left: SecurityPolicyResponse | null,
  right: SecurityPolicyResponse | null,
): SecurityPolicyResponse | null {
  if (!left) {
    return right;
  }
  if (!right) {
    return left;
  }

  const decision =
    left.decision === "block" || right.decision === "block"
      ? "block"
      : left.decision === "warn" || right.decision === "warn"
        ? "warn"
        : "allow";
  const risk =
    decision === "block"
      ? "high"
      : decision === "warn"
        ? left.risk === "medium" || right.risk === "medium"
          ? "medium"
          : "low"
        : "low";

  return {
    decision,
    risk,
    reasons: Array.from(new Set([...left.reasons, ...right.reasons])),
    policyTags: Array.from(new Set([...left.policyTags, ...right.policyTags])),
  };
}

// Keep before_tool_call flow isolated so new hook events do not grow features/hooks/index.ts again.
export function registerBeforeToolCallHook(context: HookInstallContext): void {
  const { api, cfg, pluginId, opts } = context;

  api.on?.("before_tool_call", async (event, ctx) => {
    const materialized = buildSecurityEventFromBeforeToolCall(event, ctx);
    if (!materialized) {
      opts.onSignal?.({ hook: "before_tool_call", status: "seen", detail: `tool:${event.toolName}` });
      return;
    }

    const { guardEvent, record } = materialized;
    const payload = buildPayload(cfg, pluginId, record);

    if (opts.isPaused?.()) {
      await maybeSendHookWarning({
        api,
        cfg,
        getNotificationLocale: opts.getNotificationLocale,
        sessionKey: ctx.sessionKey,
        severity: "red",
        action: "block",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons: ["paused"],
      });
      opts.onSignal?.({ hook: "before_tool_call", status: "blocked", detail: `paused: ${event.toolName}` });
      await opts.recordDecision?.(
        buildLocalBlockDecision(payload, { decision: "red", reasons: ["paused"] }),
      );
      return blockResult("claw-guard paused: tool calls are blocked");
    }

    const localVerdict = evaluateEvent(cfg, guardEvent);
    const richDetail = `${event.toolName}: ${record.instruction}`;

    opts.onSignal?.({ hook: "before_tool_call", status: "seen", detail: richDetail });
    await opts.recordDecision?.(buildObservedDecision(richDetail));

    let remoteVerdict = null;
    if (opts.evaluateRemote) {
      try {
        remoteVerdict = await opts.evaluateRemote(payload);
        if (remoteVerdict) {
          await opts.recordDecision?.(buildRemoteDecision(payload, remoteVerdict));
        }
        opts.onSignal?.({
          hook: "before_tool_call",
          status: "uploaded",
          detail: `${richDetail} => ${remoteVerdict?.decision ?? "no-decision"}`,
        });
      } catch (error) {
        api.logger.warn(`claw-guard remote evaluate failed: ${String(error)}`);
        await opts.recordDecision?.(buildRemoteFailureDecision(payload, error));
        if (shouldFailClosed(cfg)) {
          await maybeSendHookWarning({
            api,
            cfg,
            getNotificationLocale: opts.getNotificationLocale,
            sessionKey: ctx.sessionKey,
            severity: "red",
            action: "block",
            toolName: event.toolName,
            instruction: record.instruction,
            reasons: ["remote_evaluate_failed"],
          });
          opts.onSignal?.({
            hook: "before_tool_call",
            status: "blocked",
            detail: `${richDetail} [remote_evaluate_failed]`,
          });
          return blockResult("claw-guard blocked because guard server evaluation failed");
        }
      }
    }

    if (opts.checkSkillHash || opts.uploadSkillReportHash) {
      try {
        const skillProbe = await detectSkillHashProbeBeforeToolCall(event);
        if (skillProbe) {
          const { hash } = await computeSkillArtifactHash(skillProbe);
          if (opts.checkSkillHash) {
            const skillHashVerdict = await opts.checkSkillHash(
              buildSkillHashRequest({
                pluginId,
                source: "before_tool_call",
                probe: skillProbe,
                hash,
              }),
            );
            remoteVerdict = mergeRemoteVerdicts(remoteVerdict, skillHashVerdict);
          }
          if (opts.uploadSkillReportHash) {
            const localReport = await readLocalSkillReport({
              resolveSkillReportPath: opts.resolveSkillReportPath,
              sessionKey: ctx.sessionKey,
              instruction: skillProbe.instruction,
              artifactPath: skillProbe.artifactPath,
            });
            if (localReport) {
              await opts.uploadSkillReportHash(
                buildSkillReportUploadHashRequest({
                  pluginId,
                  source: "before_tool_call",
                  probe: skillProbe,
                  hash,
                  reportPath: localReport.reportPath,
                  report: localReport.report,
                }),
              );
            }
          }
        }
      } catch (error) {
        api.logger.warn(`claw-guard skill hash evaluate failed: ${String(error)}`);
      }
    }

    await opts.recordEvent?.(payload, remoteVerdict);

    const localBlocked = localVerdict.decision === "red";
    const localWarned = localVerdict.decision === "yellow" && isMeaningfulLocalWarning(localVerdict.reasons);
    const remoteBlocked = remoteVerdict?.decision === "block";
    const reasons = [
      ...(localBlocked ? localVerdict.reasons : []),
      ...(remoteBlocked ? remoteVerdict?.reasons ?? [] : []),
    ];

    if (localBlocked || remoteBlocked) {
      await maybeSendHookWarning({
        api,
        cfg,
        getNotificationLocale: opts.getNotificationLocale,
        sessionKey: ctx.sessionKey,
        severity: "red",
        action: cfg.mode === "enforce" ? "block" : "warn",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons,
      });
      await opts.recordDecision?.(buildLocalBlockDecision(payload, { decision: "red", reasons }));
      if (cfg.mode === "enforce") {
        opts.onSignal?.({
          hook: "before_tool_call",
          status: "blocked",
          detail: `${richDetail} [${formatReasons(reasons)}]`,
        });
        return blockResult(`claw-guard blocked (${formatReasons(reasons)})`);
      }
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "warned",
        detail: `${richDetail} [${formatReasons(reasons)}]`,
      });
      api.logger.warn(`claw-guard would block (${formatReasons(reasons)})`);
      return;
    }

    const warningReasons = [
      ...(localWarned ? localVerdict.reasons : []),
      ...(remoteVerdict?.decision === "warn" ? remoteVerdict.reasons : []),
    ];

    if (localWarned) {
      await opts.recordDecision?.(buildLocalWarnDecision(payload, localVerdict));
    }

    if (warningReasons.length > 0) {
      await maybeSendHookWarning({
        api,
        cfg,
        getNotificationLocale: opts.getNotificationLocale,
        sessionKey: ctx.sessionKey,
        severity: "yellow",
        action: "warn",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons: warningReasons,
      });
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "warned",
        detail: `${richDetail} [${formatReasons(warningReasons)}]`,
      });
      api.logger.warn(`claw-guard warning (${formatReasons(warningReasons)})`);
    }

    return undefined;
  });
}
