import { describe, expect, it } from "vitest";
import { resolveClawGuardConfig } from "./resolve.js";

describe("resolveClawGuardConfig", () => {
  it("returns defaults for empty input", () => {
    const cfg = resolveClawGuardConfig(undefined);

    expect(cfg.enabled).toBe(true);
    expect(cfg.mode).toBe("enforce");
    expect(cfg.intercept.installOperations).toBe(true);
    expect(cfg.model.provider).toBeUndefined();
    expect(cfg.intel.uploadEnabled).toBe(false);
    expect(cfg.intel.timeoutMs).toBe(2000);
    expect(cfg.intel.failClosed).toBe(false);
    expect(cfg.rules.allow.commands).toEqual([]);
    expect(cfg.rules.deny.urls).toEqual([]);
  });

  it("normalizes string arrays and ignores invalid values", () => {
    const cfg = resolveClawGuardConfig({
      rules: {
        allow: {
          commands: ["  npm run build ", 123, "", "node"],
          paths: [" /tmp/a ", null],
          urls: [" https://a.example ", " "],
        },
      },
    });

    expect(cfg.rules.allow.commands).toEqual(["npm run build", "node"]);
    expect(cfg.rules.allow.paths).toEqual(["/tmp/a"]);
    expect(cfg.rules.allow.urls).toEqual(["https://a.example"]);
  });
});
