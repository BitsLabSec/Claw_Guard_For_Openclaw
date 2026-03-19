import { evaluateEvent } from "../guard/engine.js";
import type { GuardDecision } from "../guard/types.js";
import {
  buildLocalBlockDecision,
  buildLocalWarnDecision,
  buildObservedDecision,
  buildRemoteDecision,
  buildRemoteFailureDecision,
} from "./decision-log.js";
import { buildSecurityEventFromBeforeToolCall } from "./security-event.js";
import {
  formatGuardBlockReason,
  formatPausedGuardBlock,
  formatRemoteFailureGuardBlock,
  resolveSupportedLocale,
} from "../i18n/index.js";
import {
  blockResult,
  buildPayload,
  formatReasons,
  maybeSendHookWarning,
  shouldFailClosed,
  type HookInstallContext,
} from "./shared.js";
import { buildSkillHashRequest, computeSkillArtifactHash, detectSkillHashProbeBeforeToolCall } from "./skill-hash.js";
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

function mergePolicyDecision(left: GuardDecision, right: GuardDecision): GuardDecision {
  if (left === "block" || right === "block") {
    return "block";
  }
  if (left === "warn" || right === "warn") {
    return "warn";
  }
  return "allow";
}

function applyModeDecision(mode: "enforce" | "standard" | "ignore", decision: GuardDecision): GuardDecision {
  if (mode === "ignore") {
    return "allow";
  }
  if (mode === "enforce") {
    return decision === "allow" ? "allow" : "block";
  }
  return decision;
}

// Keep before_tool_call flow isolated so new hook events do not grow features/hooks/index.ts again.
export function registerBeforeToolCallHook(context: HookInstallContext): void {
  const { api, cfg, pluginId, opts } = context;

  api.on?.("before_tool_call", async (event, ctx) => {
    const preferredLocale = opts.getNotificationLocale ? await opts.getNotificationLocale() : undefined;
    const locale = resolveSupportedLocale({
      preferredLocale: preferredLocale ?? cfg.notifications.defaultLocale,
      envLocale: process.env.LANG,
    });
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
        preferredLocale: locale,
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
        buildLocalBlockDecision(payload, { decision: "block", reasons: ["paused"] }),
      );
      return blockResult(formatPausedGuardBlock(locale));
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
            preferredLocale: locale,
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
          return blockResult(formatRemoteFailureGuardBlock(locale));
        }
      }
    }

    if (opts.checkSkillHash) {
      try {
        const skillProbe = await detectSkillHashProbeBeforeToolCall(event);
        if (skillProbe) {
          const { hash } = await computeSkillArtifactHash(skillProbe);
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
      } catch (error) {
        api.logger.warn(`claw-guard skill hash evaluate failed: ${String(error)}`);
      }
    }

    await opts.recordEvent?.(payload, remoteVerdict);

    const localDecision = localVerdict.decision;
    const remoteDecision = remoteVerdict?.decision ?? "allow";
    const reasons = [
      ...(localDecision !== "allow" ? localVerdict.reasons : []),
      ...(remoteDecision !== "allow" ? remoteVerdict?.reasons ?? [] : []),
    ];
    const rawDecision = mergePolicyDecision(localDecision, remoteDecision);
    const finalDecision = applyModeDecision(cfg.mode, rawDecision);

    if (finalDecision === "block") {
      await maybeSendHookWarning({
        api,
        cfg,
        preferredLocale: locale,
        getNotificationLocale: opts.getNotificationLocale,
        sessionKey: ctx.sessionKey,
        severity: "red",
        action: "block",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons,
      });
      await opts.recordDecision?.(buildLocalBlockDecision(payload, { decision: "block", reasons }));
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "blocked",
        detail: `${richDetail} [${formatReasons(reasons)}]`,
      });
      return blockResult(formatGuardBlockReason(locale, reasons));
    }

    if (localDecision === "warn") {
      await opts.recordDecision?.(buildLocalWarnDecision(payload, localVerdict));
    }

    if (finalDecision === "warn") {
      await maybeSendHookWarning({
        api,
        cfg,
        preferredLocale: locale,
        getNotificationLocale: opts.getNotificationLocale,
        sessionKey: ctx.sessionKey,
        severity: "yellow",
        action: "warn",
        toolName: event.toolName,
        instruction: record.instruction,
        reasons,
      });
      opts.onSignal?.({
        hook: "before_tool_call",
        status: "warned",
        detail: `${richDetail} [${formatReasons(reasons)}]`,
      });
      api.logger.warn(`claw-guard warning (${formatReasons(reasons)})`);
    }

    return undefined;
  });
}
