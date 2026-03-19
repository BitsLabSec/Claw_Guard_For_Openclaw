import type { OpenClawPluginApi, PluginHookBeforeToolCallResult } from "../openclaw.js";
import type { PluginHookMessageReceivedEvent } from "../types/openclaw-events.js";
import type { ClawGuardConfig } from "../config/types.js";
import { toServerCompatClawGuardMode } from "../config/mode.js";
import type {
  SecurityPolicyRequest,
  SecurityPolicyResponse,
  SkillHashCheckRequest,
  SkillHashCheckResponse,
  SkillReportUploadHashRequest,
  SkillReportUploadHashResponse,
  SkillReportUploadFileRequest,
  SkillReportUploadFileResponse,
} from "../intel/types.js";
import type { HookDecisionRecord } from "./decision-log.js";
import { sendChannelWarning } from "./channel-warning.js";

const PAUSE_ALLOWED_COMMANDS = new Set(["/sec_openclaw_upgrade", "/sec_help", "/sec_language"]);

export type HookSignal = {
  hook: "before_tool_call" | "after_tool_call" | "message_received";
  status: "seen" | "blocked" | "warned" | "uploaded";
  detail: string;
};

export type InstallHooksOptions = {
  pluginId?: string;
  onSignal?: (signal: HookSignal) => void;
  isPaused?: () => boolean;
  isPauseControlMessage?: (message: string) => boolean;
  getNotificationLocale?: () => Promise<string | undefined>;
  evaluateRemote?: (payload: SecurityPolicyRequest) => Promise<SecurityPolicyResponse | null>;
  checkSkillHash?: (payload: SkillHashCheckRequest) => Promise<SkillHashCheckResponse | null>;
  uploadSkillReportHash?: (
    payload: SkillReportUploadHashRequest,
  ) => Promise<SkillReportUploadHashResponse | null>;
  uploadSkillReportFile?: (
    payload: SkillReportUploadFileRequest,
  ) => Promise<SkillReportUploadFileResponse | null>;
  resolveSkillReportDir?: () => Promise<string>;
  recordEvent?: (payload: SecurityPolicyRequest, remote: SecurityPolicyResponse | null) => Promise<void> | void;
  recordDecision?: (decision: HookDecisionRecord) => Promise<void> | void;
};

export type HookInstallContext = {
  api: OpenClawPluginApi;
  cfg: ClawGuardConfig;
  pluginId: string;
  opts: InstallHooksOptions;
};

export function buildPayload(
  cfg: ClawGuardConfig,
  pluginId: string,
  event: SecurityPolicyRequest["event"],
): SecurityPolicyRequest {
  return {
    ts: new Date().toISOString(),
    pluginId,
    mode: toServerCompatClawGuardMode(cfg.mode),
    event,
  };
}

export function formatReasons(reasons: string[]): string {
  return reasons.filter(Boolean).join(", ") || "unspecified";
}

export function isMeaningfulLocalWarning(reasons: string[]): boolean {
  return reasons.some((reason) => reason && reason !== "default");
}

export function shouldFailClosed(cfg: ClawGuardConfig): boolean {
  return cfg.mode === "enforce" && cfg.intel.failClosed;
}

export function blockResult(reason: string): PluginHookBeforeToolCallResult {
  return { block: true, blockReason: reason };
}

export async function maybeSendHookWarning(params: {
  api: OpenClawPluginApi;
  cfg: ClawGuardConfig;
  preferredLocale?: string;
  getNotificationLocale?: () => Promise<string | undefined>;
  sessionKey?: string;
  severity: "yellow" | "red";
  action: "warn" | "block";
  toolName: string;
  instruction: string;
  reasons: string[];
}): Promise<void> {
  if (!params.sessionKey || params.reasons.length === 0) {
    return;
  }
  const preferredLocale =
    params.preferredLocale ??
    (params.getNotificationLocale ? await params.getNotificationLocale() : undefined);
  await sendChannelWarning({ ...params, preferredLocale });
}

export function readMessageBody(event: PluginHookMessageReceivedEvent): string {
  return event.content;
}

function readLeadingCommand(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed.startsWith("/")) {
    return null;
  }
  const [command = ""] = trimmed.split(/\s+/, 1);
  return command ? command.toLowerCase() : null;
}

export function defaultPauseControlMessage(message: string): boolean {
  const command = readLeadingCommand(message);
  return command ? PAUSE_ALLOWED_COMMANDS.has(command) : false;
}
