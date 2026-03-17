import type { ExposureFinding, ExposureScanner } from "./types.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasPublicBindText(input: string): boolean {
  const value = input.toLowerCase();
  return value.includes("0.0.0.0") || value.includes("::");
}

export function createBasicExposureScanner(loadConfig: () => Promise<unknown>): ExposureScanner {
  return {
    async scan() {
      const findings: ExposureFinding[] = [];
      const cfg = await loadConfig().catch(() => undefined);
      if (!isRecord(cfg)) {
        return findings;
      }
      const raw = JSON.stringify(cfg).toLowerCase();
      if (hasPublicBindText(raw)) {
        findings.push({
          id: "public-bind-detected",
          severity: "medium",
          title: "Detected public network bind configuration",
        });
      }
      if (raw.includes("http://") && !raw.includes("https://")) {
        findings.push({
          id: "insecure-http-detected",
          severity: "low",
          title: "Detected non-TLS endpoint in configuration",
        });
      }
      return findings;
    },
  };
}

