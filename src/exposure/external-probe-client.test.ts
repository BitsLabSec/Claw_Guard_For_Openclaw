import { describe, expect, it, vi } from "vitest";
import { createExternalProbeClient } from "./external-probe-client.js";

describe("createExternalProbeClient", () => {
  it("returns null when disabled or endpoint is missing", () => {
    expect(
      createExternalProbeClient({
        enabled: false,
        endpoint: "http://example.com",
      }),
    ).toBeNull();

    expect(
      createExternalProbeClient({
        enabled: true,
      }),
    ).toBeNull();
  });

  it("posts verify payload and normalizes response", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          scanId: "scan-x",
          targetIp: "35.187.233.94",
          observer: "35.187.233.94",
          probedAt: "2026-01-01T00:00:00.000Z",
          verdict: "exposed",
          confidence: 0.95,
          anyReachable: true,
          results: [{ port: 8787, reachable: true, latencyMs: 20, error: null }],
        }),
    }));

    const client = createExternalProbeClient({
      enabled: true,
      endpoint: "http://35.187.233.94:8787",
      apiKey: "abc",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(client).not.toBeNull();

    const result = await client!.verify({
      scanId: "scan-x",
      candidatePorts: [8787, 8787, 22],
      timeoutMs: 1000,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall).toBeDefined();
    const [url, init] = firstCall as unknown as [string, RequestInit];
    expect(url).toBe("http://35.187.233.94:8787/v1/exposure/verify");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer abc");
    expect(result.verdict).toBe("exposed");
    expect(result.anyReachable).toBe(true);
    expect(result.results[0]?.port).toBe(8787);
  });
});
