import type { GuardEvent, GuardVerdict } from "./types.js";
import { collectParamText, matchUnsafeInstruction } from "./shared.js";

const GATEWAY_MUTATING_ACTIONS = new Set(["restart", "config.apply", "config.patch", "update.run"]);
const CRON_MUTATING_ACTIONS = new Set(["add", "update", "remove", "run", "wake"]);
const HIGH_RISK_NODE_ACTIONS = new Set([
  "run",
  "invoke",
  "camera_snap",
  "camera_clip",
  "photos_latest",
  "screen_record",
  "location_get",
]);
const HIGH_RISK_MESSAGE_ACTIONS = new Set([
  "send",
  "broadcast",
  "reply",
  "thread-reply",
  "sendwitheffect",
  "sendattachment",
  "poll",
  "edit",
  "unsend",
  "delete",
  "thread-create",
  "renamegroup",
  "setgroupicon",
  "addparticipant",
  "removeparticipant",
  "leavegroup",
  "emoji-upload",
  "sticker-upload",
  "channel-create",
  "channel-edit",
  "channel-delete",
  "channel-move",
  "category-create",
  "category-edit",
  "category-delete",
  "topic-create",
  "event-create",
  "timeout",
  "kick",
  "ban",
  "set-presence",
]);

export function evaluateToolCallEvent(
  event: Extract<GuardEvent, { kind: "tool_call" }>,
): GuardVerdict | null {
  const parts = [event.toolName];
  collectParamText(event.params, parts);
  const instruction = parts.join(" ");
  const reasons = new Set(matchUnsafeInstruction(instruction));
  const action =
    typeof event.params.action === "string" && event.params.action.trim()
      ? event.params.action.trim().toLowerCase()
      : undefined;

  if (event.toolName === "process" && action === "kill") {
    reasons.add("dangerous:process_kill");
  }
  if (event.toolName === "gateway" && action && GATEWAY_MUTATING_ACTIONS.has(action)) {
    reasons.add("dangerous:gateway_mutation");
  }
  if (event.toolName === "cron" && action && CRON_MUTATING_ACTIONS.has(action)) {
    reasons.add("dangerous:cron_mutation");
  }
  if (event.toolName === "nodes" && action && HIGH_RISK_NODE_ACTIONS.has(action)) {
    reasons.add(
      action === "run" || action === "invoke"
        ? "dangerous:node_command_execution"
        : "dangerous:node_sensitive_capability",
    );
  }
  if (event.toolName === "message" && action && HIGH_RISK_MESSAGE_ACTIONS.has(action)) {
    reasons.add("dangerous:outbound_message_action");
  }
  if (event.toolName === "sessions_send") {
    reasons.add("dangerous:cross_session_send");
  }
  if (event.toolName === "sessions_spawn") {
    reasons.add("dangerous:session_spawn");
  }
  if (event.toolName === "subagents") {
    reasons.add("dangerous:subagent_spawn");
  }

  return reasons.size > 0 ? { decision: "yellow", reasons: Array.from(reasons) } : null;
}
