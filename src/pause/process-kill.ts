import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { PauseKillScope } from "../config/types.js";

const execFileAsync = promisify(execFile);
const DEFAULT_KILL_GRACE_MS = 3000;
const MAX_KILL_GRACE_MS = 60000;

type ProcessRow = {
  pid: number;
  ppid: number;
};

type ProcessKillDeps = {
  platform: NodeJS.Platform | string;
  listProcessRows: () => Promise<ProcessRow[] | null>;
  sendSignal: (pid: number, signal: NodeJS.Signals) => void;
  isAlive: (pid: number) => boolean;
  sleep: (ms: number) => Promise<void>;
};

export type PauseChildKillOptions = {
  enabled: boolean;
  scope: PauseKillScope;
  graceMs: number;
  rootPid?: number;
};

export type PauseChildKillResult = {
  enabled: boolean;
  skipped: boolean;
  reason?: string;
  platform: string;
  rootPid: number;
  scope: PauseKillScope;
  graceMs: number;
  attempted: number;
  terminated: number;
  forceKilled: number;
  remaining: number;
};

function parsePid(raw: string): number | null {
  const value = Number.parseInt(raw.trim(), 10);
  if (!Number.isInteger(value) || value <= 0) {
    return null;
  }
  return value;
}

function parsePsRows(stdout: string): ProcessRow[] {
  const rows: ProcessRow[] = [];
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    const parts = trimmed.split(/\s+/);
    if (parts.length < 2) {
      continue;
    }
    const pid = parsePid(parts[0] ?? "");
    const ppid = parsePid(parts[1] ?? "");
    if (!pid || !ppid) {
      continue;
    }
    rows.push({ pid, ppid });
  }
  return rows;
}

function clampGraceMs(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_KILL_GRACE_MS;
  }
  return Math.max(0, Math.min(MAX_KILL_GRACE_MS, Math.floor(value)));
}

function buildChildMap(rows: ProcessRow[]): Map<number, number[]> {
  const map = new Map<number, number[]>();
  for (const row of rows) {
    const siblings = map.get(row.ppid) ?? [];
    siblings.push(row.pid);
    map.set(row.ppid, siblings);
  }
  return map;
}

export function collectTargetPids(
  rows: ProcessRow[],
  rootPid: number,
  scope: PauseKillScope,
): number[] {
  const childMap = buildChildMap(rows);
  const directChildren = childMap.get(rootPid) ?? [];

  if (scope === "managed") {
    return [...new Set(directChildren)].filter((pid) => pid !== rootPid);
  }

  const queue = [...directChildren];
  const seen = new Set<number>();
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || seen.has(current)) {
      continue;
    }
    seen.add(current);
    const children = childMap.get(current) ?? [];
    for (const child of children) {
      if (!seen.has(child)) {
        queue.push(child);
      }
    }
  }
  return [...seen].filter((pid) => pid !== rootPid);
}

function createDefaultDeps(): ProcessKillDeps {
  return {
    platform: process.platform,
    async listProcessRows() {
      if (process.platform === "win32") {
        return null;
      }
      const { stdout } = await execFileAsync("ps", ["-A", "-o", "pid=,ppid="], {
        maxBuffer: 1024 * 1024,
      });
      return parsePsRows(stdout);
    },
    sendSignal(pid, signal) {
      process.kill(pid, signal);
    },
    isAlive(pid) {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    },
    sleep(ms) {
      return new Promise((resolve) => {
        setTimeout(resolve, ms);
      });
    },
  };
}

export async function terminateChildProcesses(
  opts: PauseChildKillOptions,
  depsOverride: Partial<ProcessKillDeps> = {},
): Promise<PauseChildKillResult> {
  const deps = { ...createDefaultDeps(), ...depsOverride };
  const rootPid = opts.rootPid ?? process.pid;
  const graceMs = clampGraceMs(opts.graceMs);
  const base: PauseChildKillResult = {
    enabled: opts.enabled,
    skipped: false,
    platform: String(deps.platform),
    rootPid,
    scope: opts.scope,
    graceMs,
    attempted: 0,
    terminated: 0,
    forceKilled: 0,
    remaining: 0,
  };

  if (!opts.enabled) {
    return {
      ...base,
      skipped: true,
      reason: "disabled",
    };
  }

  if (deps.platform === "win32") {
    return {
      ...base,
      skipped: true,
      reason: "unsupported_platform",
    };
  }

  const rows = await deps.listProcessRows().catch(() => null);
  if (!rows) {
    return {
      ...base,
      skipped: true,
      reason: "process_list_unavailable",
    };
  }

  const targets = collectTargetPids(rows, rootPid, opts.scope).filter(
    (pid) => pid !== process.pid && pid > 0,
  );
  if (targets.length === 0) {
    return base;
  }

  let terminated = 0;
  for (const pid of targets) {
    try {
      deps.sendSignal(pid, "SIGTERM");
      terminated += 1;
    } catch {
      continue;
    }
  }

  if (graceMs > 0) {
    await deps.sleep(graceMs);
  }

  let forceKilled = 0;
  for (const pid of targets) {
    let alive = false;
    try {
      alive = deps.isAlive(pid);
    } catch {
      alive = false;
    }
    if (!alive) {
      continue;
    }
    try {
      deps.sendSignal(pid, "SIGKILL");
      forceKilled += 1;
    } catch {
      continue;
    }
  }

  let remaining = 0;
  for (const pid of targets) {
    try {
      if (deps.isAlive(pid)) {
        remaining += 1;
      }
    } catch {
      continue;
    }
  }

  return {
    ...base,
    attempted: targets.length,
    terminated,
    forceKilled,
    remaining,
  };
}
