import { mkdir, appendFile } from "node:fs/promises";
import path from "node:path";
import type { AuditEntry, AuditWriter } from "./types.js";

export function createFileAuditWriter(filePath: string): AuditWriter {
  return {
    async write(entry: AuditEntry) {
      const dir = path.dirname(filePath);
      await mkdir(dir, { recursive: true });
      await appendFile(filePath, `${JSON.stringify(entry)}\n`, "utf8");
    },
  };
}

