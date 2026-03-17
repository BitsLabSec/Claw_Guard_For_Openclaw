import { readFile } from "node:fs/promises";

export type AuditJsonLine = Record<string, unknown>;

export type AuditSummary = {
  total: number;
  blocked: number;
  warned: number;
  observed: number;
  uploaded: number;
  byKind: Record<string, number>;
};

export type AuditQueryService = {
  readRecentLines: (maxEntries: number) => Promise<AuditJsonLine[]>;
  summarize: (lines: AuditJsonLine[]) => AuditSummary;
  readTail: (size: number) => Promise<{ count: number; entries: AuditJsonLine[] }>;
  readBlockStats: (size: number) => Promise<AuditSummary>;
};

// Reuse the same audit parsing rules for commands and dashboard summaries.
export function createAuditQueryService(logPath: string): AuditQueryService {
  const readHookDecision = (line: AuditJsonLine): { kind?: unknown } | null => {
    const entryType = typeof line.type === "string" ? line.type : undefined;
    if (entryType && entryType !== "hook_decision") {
      return null;
    }
    const hookDecision = line.hookDecision;
    if (!hookDecision || typeof hookDecision !== "object" || Array.isArray(hookDecision)) {
      return null;
    }
    return hookDecision as { kind?: unknown };
  };

  const readRecentLines = async (maxEntries: number): Promise<AuditJsonLine[]> => {
    const raw = await readFile(logPath, "utf8");
    const lines = raw
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(-maxEntries);

    const parsed: AuditJsonLine[] = [];
    for (const line of lines) {
      try {
        parsed.push(JSON.parse(line) as AuditJsonLine);
      } catch {
        parsed.push({ malformed: true, raw: line });
      }
    }
    return parsed;
  };

  const summarize = (lines: AuditJsonLine[]): AuditSummary => {
    const summary: AuditSummary = {
      total: lines.length,
      blocked: 0,
      warned: 0,
      observed: 0,
      uploaded: 0,
      byKind: {},
    };

    for (const line of lines) {
      const record = readHookDecision(line);
      if (!record) {
        continue;
      }
      const kind = typeof record.kind === "string" ? record.kind : "unknown";
      summary.byKind[kind] = (summary.byKind[kind] ?? 0) + 1;
      if (kind.includes("block")) {
        summary.blocked += 1;
      } else if (kind.includes("warn")) {
        summary.warned += 1;
      } else if (kind === "observed") {
        summary.observed += 1;
      } else if (kind.includes("remote_")) {
        summary.uploaded += 1;
      }
    }

    return summary;
  };

  return {
    readRecentLines,
    summarize,
    async readTail(size) {
      const entries = await readRecentLines(size).catch((err) => [{ error: String(err) }]);
      return { count: entries.length, entries };
    },
    async readBlockStats(size) {
      const entries = await readRecentLines(size).catch(() => []);
      return summarize(entries);
    },
  };
}
