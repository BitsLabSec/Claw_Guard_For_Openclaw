import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createAuditQueryService } from "./audit-query-service.js";

describe("createAuditQueryService", () => {
  it("summarizes typed hook decision entries", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-audit-query-"));
    const logPath = path.join(tempDir, "audit.jsonl");
    await writeFile(
      logPath,
      [
        JSON.stringify({
          type: "hook_decision",
          ts: "2026-03-17T00:00:00.000Z",
          hookDecision: { kind: "remote_block", detail: "exec: rm -rf /", reasons: ["blocked:destructive_delete"] },
        }),
        JSON.stringify({
          type: "remote_evaluation",
          ts: "2026-03-17T00:00:01.000Z",
          securityRequest: { pluginId: "claw-guard" },
          securityResponse: null,
        }),
      ].join("\n"),
      "utf8",
    );

    const service = createAuditQueryService(logPath);
    const summary = await service.readBlockStats(20);

    expect(summary.total).toBe(2);
    expect(summary.blocked).toBe(1);
    expect(summary.byKind.remote_block).toBe(1);
  });

  it("keeps backward compatibility with legacy hook decision entries", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-audit-query-"));
    const logPath = path.join(tempDir, "audit.jsonl");
    await writeFile(
      logPath,
      JSON.stringify({
        ts: "2026-03-17T00:00:00.000Z",
        hookDecision: { kind: "remote_warn", detail: "command: openclaw plugins install", reasons: ["flagged:plugin_install"] },
      }),
      "utf8",
    );

    const service = createAuditQueryService(logPath);
    const summary = await service.readBlockStats(20);

    expect(summary.total).toBe(1);
    expect(summary.warned).toBe(1);
    expect(summary.byKind.remote_warn).toBe(1);
  });
});
