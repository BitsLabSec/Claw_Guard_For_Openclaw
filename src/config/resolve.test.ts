import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveClawGuardConfig } from "./resolve.js";

describe("resolveClawGuardConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns defaults for empty input", () => {
    const cfg = resolveClawGuardConfig(undefined);

    expect(cfg.enabled).toBe(true);
    expect(cfg.mode).toBe("standard");
    expect(cfg.notifications.channelWarningsEnabled).toBe(true);
    expect(cfg.notifications.defaultLocale).toBeUndefined();
    expect(cfg.pause.active).toBe(false);
    expect(cfg.pause.killChildren).toBe(true);
    expect(cfg.pause.killScope).toBe("managed");
    expect(cfg.pause.killGraceMs).toBe(3000);
    expect(cfg.intercept.installOperations).toBe(true);
    expect(cfg.model.provider).toBeUndefined();
    expect(cfg.intel.uploadEnabled).toBe(false);
    expect(cfg.intel.endpoint).toBe("https://api.clawguard.cc");
    expect(cfg.intel.timeoutMs).toBe(2000);
    expect(cfg.intel.failClosed).toBe(false);
    expect(cfg.skillReport.enabled).toBe(true);
    expect(cfg.rules.allow.commands).toEqual([]);
    expect(cfg.rules.deny.urls).toEqual([]);
  });

  it("falls back to the default intel endpoint when configured endpoint is blank", () => {
    const cfg = resolveClawGuardConfig({
      intel: {
        endpoint: "   ",
      },
    });

    expect(cfg.intel.endpoint).toBe("https://api.clawguard.cc");
  });

  it("prefers CG intel env overrides over config values", () => {
    vi.stubEnv("CG_INTEL_ENDPOINT", "http://127.0.0.1:8787");
    vi.stubEnv("CG_INTEL_API_KEY", "local-dev-key");

    const cfg = resolveClawGuardConfig({
      intel: {
        endpoint: "https://api.clawguard.cc",
        apiKey: "prod-key",
      },
    });

    expect(cfg.intel.endpoint).toBe("http://127.0.0.1:8787");
    expect(cfg.intel.apiKey).toBe("local-dev-key");
  });

  it("normalizes string arrays and ignores invalid values", () => {
    const cfg = resolveClawGuardConfig({
      pause: { active: true, killChildren: false, killScope: "descendants", killGraceMs: 7777 },
      rules: {
        allow: {
          commands: ["  npm run build ", 123, "", "node"],
          paths: [" /tmp/a ", null],
          urls: [" https://a.example ", " "],
        },
      },
    });

    expect(cfg.pause.active).toBe(true);
    expect(cfg.pause.killChildren).toBe(false);
    expect(cfg.pause.killScope).toBe("descendants");
    expect(cfg.pause.killGraceMs).toBe(7777);
    expect(cfg.rules.allow.commands).toEqual(["npm run build", "node"]);
    expect(cfg.rules.allow.paths).toEqual(["/tmp/a"]);
    expect(cfg.rules.allow.urls).toEqual(["https://a.example"]);
  });

  it("keeps notification locale when configured and trims it", () => {
    const cfg = resolveClawGuardConfig({
      notifications: {
        channelWarningsEnabled: false,
        defaultLocale: "  ja-JP  ",
      },
    });

    expect(cfg.notifications.channelWarningsEnabled).toBe(false);
    expect(cfg.notifications.defaultLocale).toBe("ja-JP");
  });

  it("maps legacy audit mode to ignore", () => {
    const cfg = resolveClawGuardConfig({ mode: "audit" });

    expect(cfg.mode).toBe("ignore");
  });
});
