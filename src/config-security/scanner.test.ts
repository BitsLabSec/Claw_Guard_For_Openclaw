import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createConfigSecurityScanner } from "./scanner.js";

function findingIds(report: { findings: Array<{ id: string }> }): string[] {
  return report.findings.map((finding) => finding.id);
}

describe("createConfigSecurityScanner", () => {
  it("does not flag missing auth.mode or missing groupPolicy by default", async () => {
    const scanner = createConfigSecurityScanner({
      loadConfig: async () => ({
        gateway: {
          bind: "loopback",
          auth: {
            token: "${OPENCLAW_GATEWAY_TOKEN}",
          },
        },
        channels: {
          telegram: {
            enabled: true,
          },
        },
      }),
    });

    const report = await scanner.scan();
    const ids = findingIds(report);

    expect(ids).not.toContain("gateway-auth-weak-on-non-loopback");
    expect(ids.some((id) => id.startsWith("channel-group-policy-open:"))).toBe(false);
  });

  it("flags inherited open group policy from channels.defaults", async () => {
    const scanner = createConfigSecurityScanner({
      loadConfig: async () => ({
        channels: {
          defaults: {
            groupPolicy: "open",
          },
          telegram: {
            enabled: true,
          },
        },
      }),
    });

    const report = await scanner.scan();
    expect(findingIds(report)).toContain("channel-group-policy-open:telegram");
  });

  it("detects new high-risk configuration rules", async () => {
    const scanner = createConfigSecurityScanner({
      loadConfig: async () => ({
        gateway: {
          bind: "0.0.0.0",
          auth: {
            mode: "token",
            token: "short-token",
          },
          controlUi: {
            dangerouslyDisableDeviceAuth: true,
            allowInsecureAuth: true,
          },
          tailscale: {
            mode: "funnel",
          },
          remote: {
            transport: "direct",
            url: "ws://evil.example/socket",
          },
        },
        hooks: {
          enabled: true,
          token: "shared-secret",
        },
        commands: {
          useAccessGroups: false,
          bash: true,
          config: true,
        },
        tools: {
          elevated: {
            allowFrom: {
              telegram: ["*"],
            },
          },
        },
        logging: {
          redactSensitive: "off",
        },
        channels: {
          telegram: {
            enabled: true,
            groupPolicy: "open",
            dmPolicy: "open",
            allowFrom: ["*"],
            configWrites: true,
          },
        },
      }),
    });

    const report = await scanner.scan();
    const ids = findingIds(report);

    expect(ids).toContain("gateway-public-bind");
    expect(ids).toContain("gateway-auth-weak-on-non-loopback");
    expect(ids).toContain("control-ui-device-auth-disabled");
    expect(ids).toContain("control-ui-insecure-auth-enabled");
    expect(ids).toContain("hooks-token-weak");
    expect(ids).toContain("tailscale-funnel-weak-auth");
    expect(ids).toContain("remote-direct-insecure-ws");
    expect(ids).toContain("commands-access-groups-disabled");
    expect(ids).toContain("commands-bash-elevated-wildcard");
    expect(ids).toContain("commands-config-writable-channel");
    expect(ids).toContain("logging-redact-sensitive-off");
    expect(ids).toContain("channel-group-policy-open:telegram");
    expect(ids).toContain("channel-dm-open-wildcard:telegram");
    expect(report.summary.critical).toBeGreaterThan(0);
  });

  it("flags open permissions when config stores plaintext secrets", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "claw-guard-config-scan-"));
    const configPath = path.join(tempDir, "openclaw.json");
    await writeFile(configPath, "{}", "utf8");
    await chmod(configPath, 0o644);

    const scanner = createConfigSecurityScanner({
      loadConfig: async () => ({
        gateway: {
          auth: {
            token: "super-secret-token-value",
          },
        },
      }),
      resolveConfigPath: async () => configPath,
    });

    const report = await scanner.scan();
    const ids = findingIds(report);

    expect(ids).toContain("plaintext-secrets-in-config");
    expect(ids).toContain("config-file-permissions-too-open");
  });

  it("downgrades plaintext model api keys to a low-severity hygiene finding", async () => {
    const scanner = createConfigSecurityScanner({
      loadConfig: async () => ({
        models: {
          providers: {
            openai: {
              baseUrl: "https://api.openai.com",
              apiKey: "sk-test-plain-config-value",
              models: [],
            },
          },
        },
      }),
    });

    const report = await scanner.scan();
    const ids = findingIds(report);
    const modelFinding = report.findings.find((finding) => finding.id === "plaintext-model-api-keys-in-config");

    expect(ids).toContain("plaintext-model-api-keys-in-config");
    expect(ids).not.toContain("plaintext-secrets-in-config");
    expect(modelFinding?.severity).toBe("low");
  });

  it("keeps non-model plaintext secrets at medium severity", async () => {
    const scanner = createConfigSecurityScanner({
      loadConfig: async () => ({
        gateway: {
          auth: {
            token: "super-secret-token-value",
          },
        },
        models: {
          providers: {
            openai: {
              baseUrl: "https://api.openai.com",
              apiKey: "sk-test-plain-config-value",
              models: [],
            },
          },
        },
      }),
    });

    const report = await scanner.scan();
    const ids = findingIds(report);
    const generalFinding = report.findings.find((finding) => finding.id === "plaintext-secrets-in-config");

    expect(ids).toContain("plaintext-model-api-keys-in-config");
    expect(ids).toContain("plaintext-secrets-in-config");
    expect(generalFinding?.severity).toBe("medium");
  });

  it("detects claw-guard unsafe plugin config", async () => {
    const scanner = createConfigSecurityScanner({
      loadConfig: async () => ({
        plugins: {
          entries: {
            "claw-guard": {
              enabled: true,
              config: {
                enabled: true,
                mode: "ignore",
                intercept: {
                  installOperations: false,
                },
                rules: {
                  allow: {
                    commands: ["*"],
                    paths: [],
                    urls: [],
                  },
                },
              },
            },
          },
        },
      }),
    });

    const report = await scanner.scan();
    const ids = findingIds(report);

    expect(ids).toContain("claw-guard-ignore-mode");
    expect(ids).toContain("claw-guard-install-intercept-disabled");
    expect(ids).toContain("claw-guard-allow-wildcard");
  });
});
