import { buildLocalBlockDecision, buildObservedDecision } from "./decision-log.js";
import { buildSecurityEventFromMessageReceived } from "./security-event.js";
import {
  buildPayload,
  defaultPauseControlMessage,
  readMessageBody,
  type HookInstallContext,
} from "./shared.js";

// Keep message_received behavior separate so additional message flows stay additive.
export function registerMessageReceivedHook(context: HookInstallContext): void {
  const { api, cfg, pluginId, opts } = context;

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
        await opts.recordDecision?.(buildObservedDecision(`pause_control: ${snippet}`));
        return;
      }
      opts.onSignal?.({ hook: "message_received", status: "blocked", detail: `paused: ${snippet}` });
      await opts.recordDecision?.(
        buildLocalBlockDecision(buildPayload(cfg, pluginId, record), {
          decision: "red",
          reasons: ["paused"],
        }),
      );
      throw new Error("claw-guard paused: incoming messages are blocked");
    }

    if (process.env.NODE_ENV !== "production") {
      opts.onSignal?.({ hook: "message_received", status: "seen", detail: snippet });
    }
    await opts.recordDecision?.(buildObservedDecision(snippet));
  });
}
