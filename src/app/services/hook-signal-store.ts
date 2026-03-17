import type { HookSignal } from "../../features/hooks/index.js";

export type RecordedHookSignal = {
  ts: string;
  hook: string;
  status: string;
  detail: string;
};

export type HookSignalStore = {
  record: (signal: HookSignal) => RecordedHookSignal;
  recent: (limit: number) => RecordedHookSignal[];
};

// Keep the bounded hook history outside bootstrap so dashboard status can read it directly.
export function createHookSignalStore(maxSize = 200): HookSignalStore {
  const signals: RecordedHookSignal[] = [];

  return {
    record(signal) {
      const event: RecordedHookSignal = { ts: new Date().toISOString(), ...signal };
      signals.push(event);
      if (signals.length > maxSize) {
        signals.splice(0, signals.length - maxSize);
      }
      return event;
    },
    recent(limit) {
      return signals.slice(-limit);
    },
  };
}
