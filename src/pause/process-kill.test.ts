import { describe, expect, it, vi } from "vitest";
import { collectTargetPids, terminateChildProcesses } from "./process-kill.js";

describe("collectTargetPids", () => {
  const rows = [
    { pid: 101, ppid: 1 },
    { pid: 102, ppid: 1 },
    { pid: 201, ppid: 101 },
    { pid: 202, ppid: 101 },
    { pid: 301, ppid: 201 },
  ];

  it("returns direct children for managed scope", () => {
    expect(collectTargetPids(rows, 1, "managed").sort((a, b) => a - b)).toEqual([101, 102]);
  });

  it("returns full descendants for descendants scope", () => {
    expect(collectTargetPids(rows, 1, "descendants").sort((a, b) => a - b)).toEqual([
      101, 102, 201, 202, 301,
    ]);
  });
});

describe("terminateChildProcesses", () => {
  it("skips when disabled", async () => {
    const result = await terminateChildProcesses(
      {
        enabled: false,
        scope: "managed",
        graceMs: 3000,
        rootPid: 1,
      },
      {
        platform: "darwin",
      },
    );

    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("disabled");
  });

  it("skips on unsupported windows platform", async () => {
    const result = await terminateChildProcesses(
      {
        enabled: true,
        scope: "managed",
        graceMs: 3000,
        rootPid: 1,
      },
      {
        platform: "win32",
      },
    );

    expect(result.skipped).toBe(true);
    expect(result.reason).toBe("unsupported_platform");
  });

  it("sends SIGTERM then SIGKILL for remaining alive processes", async () => {
    const alive = new Set<number>([11, 12]);
    const sendSignal = vi.fn((pid: number, signal: NodeJS.Signals) => {
      if (signal === "SIGTERM" && pid === 11) {
        alive.delete(pid);
      }
      if (signal === "SIGKILL" && pid === 12) {
        alive.delete(pid);
      }
    });
    const isAlive = vi.fn((pid: number) => alive.has(pid));

    const result = await terminateChildProcesses(
      {
        enabled: true,
        scope: "managed",
        graceMs: 1,
        rootPid: 1,
      },
      {
        platform: "darwin",
        listProcessRows: async () => [
          { pid: 11, ppid: 1 },
          { pid: 12, ppid: 1 },
          { pid: 21, ppid: 12 },
        ],
        sendSignal,
        isAlive,
        sleep: async () => undefined,
      },
    );

    expect(result.skipped).toBe(false);
    expect(result.attempted).toBe(2);
    expect(result.terminated).toBe(2);
    expect(result.forceKilled).toBe(1);
    expect(result.remaining).toBe(0);
    expect(sendSignal).toHaveBeenCalledWith(11, "SIGTERM");
    expect(sendSignal).toHaveBeenCalledWith(12, "SIGTERM");
    expect(sendSignal).toHaveBeenCalledWith(12, "SIGKILL");
  });
});
