import { describe, expect, it } from "vitest";
import { createBasicExposureScanner } from "./basic-scanner.js";

describe("createBasicExposureScanner", () => {
  it("returns finding for public bind text", async () => {
    const scanner = createBasicExposureScanner(async () => ({
      gateway: { host: "0.0.0.0" },
    }));
    const findings = await scanner.scan();
    expect(findings.some((f) => f.id === "public-bind-detected")).toBe(true);
  });

  it("returns finding for non-tls endpoint text", async () => {
    const scanner = createBasicExposureScanner(async () => ({
      webhook: { endpoint: "http://example.com/hook" },
    }));
    const findings = await scanner.scan();
    expect(findings.some((f) => f.id === "insecure-http-detected")).toBe(true);
  });
});

