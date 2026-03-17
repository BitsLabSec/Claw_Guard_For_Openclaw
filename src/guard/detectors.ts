import type { GuardDetection, GuardDetector, GuardEvent } from "./types.js";

const DETECTORS: GuardDetector[] = [
  {
    name: "command",
    detect(event) {
      return event.kind === "command" ? { subject: "command", event } : null;
    },
  },
  {
    name: "file",
    detect(event) {
      return event.kind === "file" ? { subject: "file", event } : null;
    },
  },
  {
    name: "url",
    detect(event) {
      return event.kind === "url" ? { subject: "url", event } : null;
    },
  },
  {
    name: "tool_call",
    detect(event) {
      return event.kind === "tool_call" ? { subject: "tool_call", event } : null;
    },
  },
];

// Keep the detector registry explicit so new risk object types are additive.
export function detectGuardEvent(event: GuardEvent): GuardDetection | null {
  for (const detector of DETECTORS) {
    const detection = detector.detect(event);
    if (detection) {
      return detection;
    }
  }
  return null;
}
