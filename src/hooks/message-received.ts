import { buildSecurityEventFromMessageReceived } from "./security-event.js";
import {
  defaultPauseControlMessage,
  readMessageBody,
  type HookInstallContext,
} from "./shared.js";

function shouldLogReceivedMessages(): boolean {
  const rawValue = process.env.CG_LOG_RECEIVED_MESSAGES;
  if (typeof rawValue !== "string") {
    return false;
  }
  const normalizedValue = rawValue.trim().toLowerCase();
  // Require an explicit opt-in so published plugin builds do not log message snippets by default.
  return normalizedValue === "1" || normalizedValue === "true" || normalizedValue === "yes";
}

// Keep message_received behavior separate so additional message flows stay additive.
export function registerMessageReceivedHook(context: HookInstallContext): void {
  const { api, opts } = context;

  api.on?.("message_received", async (event) => {
    const body = readMessageBody(event);
    if (!body) {
      return;
    }
    const record = buildSecurityEventFromMessageReceived(event);
    if (!record) {
      return;
    }
    const snippet = record.instruction.length > 120 ? `${record.instruction.slice(0, 120)}...` : record.instruction;

    if (opts.isPaused?.()) {
      const isControlMessage = opts.isPauseControlMessage?.(body) ?? defaultPauseControlMessage(body);
      if (isControlMessage) {
        opts.onSignal?.({ hook: "message_received", status: "seen", detail: `pause_control: ${snippet}` });
        return;
      }
      opts.onSignal?.({ hook: "message_received", status: "blocked", detail: `paused: ${snippet}` });
      throw new Error("claw-guard paused: incoming messages are blocked");
    }

    if (shouldLogReceivedMessages()) {
      opts.onSignal?.({ hook: "message_received", status: "seen", detail: snippet });
    }
  });
}
