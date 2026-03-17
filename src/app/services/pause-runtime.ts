import { access } from "node:fs/promises";
import {
  applyEmergencyPause,
  applyEmergencyResume,
  clearPauseSnapshot,
  dispatchEmergencySignal,
  readPauseSnapshot,
  resolveEmergencySignal,
  writePauseSnapshot,
} from "../../pause/controller.js";
import {
  terminateChildProcesses,
  type PauseChildKillResult,
} from "../../pause/process-kill.js";
import type { ClawGuardConfig } from "../../config/types.js";
import type { GuardEvent } from "../../guard/types.js";
import type { OpenClawPluginApi } from "../../openclaw.js";
import type { OpenClawFileAccess } from "../../runtime/openclaw-files.js";

type PauseAction = "pause" | "resume";
type PauseSignalDispatch = "scheduled" | "emit" | "kill" | "failed";

type SnapshotState = {
  exists: boolean;
  valid: boolean;
  savedAt: string | null;
};

export type PauseRuntimeState = {
  paused: boolean;
  lastAction: PauseAction | null;
  lastActionAt: string | null;
  lastSignal: "SIGUSR1" | "SIGTERM" | null;
  lastSignalDispatch: PauseSignalDispatch | null;
  lastChildKill: PauseChildKillResult | null;
};

export type PauseRuntime = {
  getState: () => PauseRuntimeState;
  isPaused: () => boolean;
  syncConfiguredPause: (active: boolean) => void;
  runPause: () => Promise<Record<string, unknown>>;
  runResume: () => Promise<Record<string, unknown>>;
  readStatus: () => Promise<Record<string, unknown>>;
};

type CreatePauseRuntimeDeps = {
  api: OpenClawPluginApi;
  cfg: ClawGuardConfig;
  fileAccess: OpenClawFileAccess;
  resolvePauseSnapshotPath: () => Promise<string>;
  readConfigPauseActive: (config: unknown) => boolean | null;
  writeAudit: (event: GuardEvent) => Promise<void>;
  onDashboardAction: (kind: string, result: Record<string, unknown>) => void;
};

async function detectSnapshotState(filePath: string): Promise<SnapshotState> {
  const snapshot = await readPauseSnapshot(filePath);
  if (snapshot) {
    return {
      exists: true,
      valid: true,
      savedAt: snapshot.savedAt,
    };
  }
  try {
    await access(filePath);
    return {
      exists: true,
      valid: false,
      savedAt: null,
    };
  } catch {
    return {
      exists: false,
      valid: false,
      savedAt: null,
    };
  }
}

// Isolate emergency pause orchestration so command and dashboard callers reuse one workflow.
export function createPauseRuntime(deps: CreatePauseRuntimeDeps): PauseRuntime {
  const state: PauseRuntimeState = {
    paused: deps.cfg.pause.active,
    lastAction: null,
    lastActionAt: null,
    lastSignal: null,
    lastSignalDispatch: null,
    lastChildKill: null,
  };

  const scheduleEmergencyInterrupt = (
    signal: "SIGUSR1" | "SIGTERM",
    reason: "sec_pause" | "sec_resume",
  ): void => {
    state.lastSignal = signal;
    state.lastSignalDispatch = "scheduled";
    setTimeout(() => {
      try {
        const dispatch = dispatchEmergencySignal(signal);
        state.lastSignalDispatch = dispatch;
        deps.api.logger.warn(`claw-guard ${reason} dispatched ${signal} (${dispatch})`);
      } catch (err) {
        state.lastSignalDispatch = "failed";
        deps.api.logger.error(`claw-guard ${reason} failed to dispatch ${signal}: ${String(err)}`);
      }
    }, 0);
  };

  return {
    getState() {
      return state;
    },
    isPaused() {
      return state.paused;
    },
    syncConfiguredPause(active) {
      state.paused = active;
    },
    async runPause() {
      if (state.paused) {
        const result = {
          ok: true,
          paused: true,
          message: "already paused",
        };
        deps.onDashboardAction("pause", result);
        return result;
      }

      const snapshotPath = await deps.resolvePauseSnapshotPath();
      const currentConfig = await deps.fileAccess.loadConfig();
      const { nextConfig, snapshot, pausedChannels } = applyEmergencyPause(currentConfig);
      await writePauseSnapshot(snapshotPath, snapshot);

      try {
        await deps.fileAccess.writeConfig(nextConfig);
      } catch (err) {
        await clearPauseSnapshot(snapshotPath).catch(() => undefined);
        throw err;
      }

      state.paused = true;
      state.lastAction = "pause";
      state.lastActionAt = new Date().toISOString();
      deps.cfg.pause.active = true;

      const childKill = await terminateChildProcesses({
        enabled: deps.cfg.pause.killChildren,
        scope: deps.cfg.pause.killScope,
        graceMs: deps.cfg.pause.killGraceMs,
        rootPid: process.pid,
      }).catch((err) => ({
        enabled: deps.cfg.pause.killChildren,
        skipped: true,
        reason: `error:${String(err)}`,
        platform: process.platform,
        rootPid: process.pid,
        scope: deps.cfg.pause.killScope,
        graceMs: deps.cfg.pause.killGraceMs,
        attempted: 0,
        terminated: 0,
        forceKilled: 0,
        remaining: 0,
      }));
      state.lastChildKill = childKill;
      deps.api.logger.warn(
        `claw-guard sec_pause child-kill scope=${childKill.scope} ` +
          `attempted=${childKill.attempted} forceKilled=${childKill.forceKilled} ` +
          `remaining=${childKill.remaining} skipped=${childKill.skipped} reason=${childKill.reason ?? "none"}`,
      );

      const signal = resolveEmergencySignal(nextConfig);
      scheduleEmergencyInterrupt(signal, "sec_pause");

      void deps.writeAudit({
        kind: "command",
        command: "sec_pause",
        args: `signal=${signal}`,
      }).catch((err) => {
        deps.api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
      });

      const result = {
        ok: true,
        paused: true,
        snapshotPath,
        pausedChannels,
        childKill,
        signal,
        actionAt: state.lastActionAt,
      };
      deps.onDashboardAction("pause", result);
      return result;
    },
    async runResume() {
      const snapshotPath = await deps.resolvePauseSnapshotPath();
      const snapshot = await readPauseSnapshot(snapshotPath);
      if (!snapshot) {
        const result = {
          ok: false,
          error: "pause snapshot missing or invalid, resume aborted",
          snapshotPath,
        };
        deps.onDashboardAction("resume", result);
        return result;
      }

      const currentConfig = await deps.fileAccess.loadConfig();
      const { nextConfig, restoredChannels } = applyEmergencyResume(currentConfig, snapshot);
      await deps.fileAccess.writeConfig(nextConfig);
      await clearPauseSnapshot(snapshotPath);

      state.paused = false;
      state.lastAction = "resume";
      state.lastActionAt = new Date().toISOString();
      deps.cfg.pause.active = false;
      state.lastChildKill = null;

      const signal: "SIGUSR1" = "SIGUSR1";
      scheduleEmergencyInterrupt(signal, "sec_resume");

      void deps.writeAudit({
        kind: "command",
        command: "sec_resume",
        args: `signal=${signal}`,
      }).catch((err) => {
        deps.api.logger.warn(`claw-guard audit write failed: ${String(err)}`);
      });

      const result = {
        ok: true,
        paused: false,
        snapshotPath,
        restoredChannels,
        signal,
        actionAt: state.lastActionAt,
      };
      deps.onDashboardAction("resume", result);
      return result;
    },
    async readStatus() {
      const snapshotPath = await deps.resolvePauseSnapshotPath();
      const snapshotState = await detectSnapshotState(snapshotPath);
      const currentConfig = await deps.fileAccess.loadConfig().catch(() => null);
      const configPauseActive = deps.readConfigPauseActive(currentConfig);
      return {
        paused: state.paused,
        configPauseActive,
        snapshot: {
          path: snapshotPath,
          exists: snapshotState.exists,
          valid: snapshotState.valid,
          savedAt: snapshotState.savedAt,
        },
        lastAction: state.lastAction,
        lastActionAt: state.lastActionAt,
        lastChildKill: state.lastChildKill,
        lastSignal: state.lastSignal,
        lastSignalDispatch: state.lastSignalDispatch,
      };
    },
  };
}
