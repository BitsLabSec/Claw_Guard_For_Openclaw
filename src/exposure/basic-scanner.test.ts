import { describe, expect, it } from "vitest";
import { createBasicExposureScanner } from "./basic-scanner.js";

describe("createBasicExposureScanner", () => {
  it("returns risk report for public bind in quick mode", async () => {
    const scanner = createBasicExposureScanner(async () => ({
      gateway: { bind: "0.0.0.0", port: 8787 },
    }));
    const report = await scanner.scan({ mode: "quick" });
    expect(report.mode).toBe("quick");
    expect(report.status).toBe("risk");
    expect(report.findings.some((f) => f.id === "public-bind-detected")).toBe(true);
  });

  it("returns runtime exposure finding in standard mode", async () => {
    const scanner = createBasicExposureScanner(
      async () => ({
        gateway: { bind: "loopback", port: 8787 },
      }),
      {
        probeTcp: async (host, port) => host === "192.168.1.10" && port === 8787,
        networkInterfaces: () => ({
          en0: [
            {
              address: "192.168.1.10",
              netmask: "255.255.255.0",
              family: "IPv4",
              mac: "00:00:00:00:00:00",
              internal: false,
              cidr: "192.168.1.10/24",
            },
          ],
        }),
      },
    );
    const report = await scanner.scan({ mode: "standard" });
    expect(report.mode).toBe("standard");
    expect(report.status).toBe("risk");
    expect(report.findings.some((f) => f.id === "runtime-non-loopback-reachable")).toBe(true);
  });

  it("marks strict mode as unknown without external probe integration", async () => {
    const scanner = createBasicExposureScanner(async () => ({
      gateway: { bind: "loopback", port: 8787 },
      hooks: { endpoint: "http://example.com/hook" },
    }));
    const report = await scanner.scan({ mode: "strict" });
    expect(report.mode).toBe("strict");
    expect(report.status).toBe("risk");
    expect(report.findings.some((f) => f.id === "external-probe-unavailable")).toBe(true);
    expect(report.findings.some((f) => f.id === "insecure-http-detected")).toBe(true);
  });

  it("marks strict mode as exposed when external probe confirms reachability", async () => {
    const scanner = createBasicExposureScanner(
      async () => ({
        gateway: { bind: "loopback", port: 8787 },
      }),
      {
        externalProbe: async () => ({
          scanId: "scan-x",
          targetIp: "35.187.233.94",
          observer: "35.187.233.94",
          probedAt: new Date().toISOString(),
          verdict: "exposed",
          confidence: 0.95,
          anyReachable: true,
          results: [{ port: 8787, reachable: true, latencyMs: 30, error: null }],
          reason: "ok",
        }),
      },
    );

    const report = await scanner.scan({ mode: "strict" });
    expect(report.status).toBe("exposed");
    expect(report.findings.some((f) => f.id === "external-public-reachable")).toBe(true);
  });
});
