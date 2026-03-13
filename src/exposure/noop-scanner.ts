import type { ExposureScanner } from "./types.js";

export const noopExposureScanner: ExposureScanner = {
  async scan() {
    return {
      scannedAt: new Date().toISOString(),
      mode: "quick",
      status: "unknown",
      confidence: 0,
      summary: { high: 0, medium: 0, low: 0 },
      findings: [],
      recommendations: [],
    };
  },
};
