import { registerMessageReceivedHook } from "../../hooks/message-received.js";
import type { HookRegistration } from "./types.js";

// Keep message_received registration separate from the hooks registry root.
export const messageReceivedHookRegistration: HookRegistration = {
  hookName: "message_received",
  install: registerMessageReceivedHook,
};
