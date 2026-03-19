import { describe, expect, it } from "vitest";
import {
  formatBlockStatsCommand,
  formatGuardBlockReason,
  formatGuardNotice,
  formatLanguageCommand,
  formatPausedGuardBlock,
  formatRemoteFailureGuardBlock,
  formatSecurityScanCommand,
  formatUninstallCommand,
  formatUpgradeCommand,
  resolveNoticeLocale,
  resolveSupportedLocale,
} from "./index.js";

describe("i18n notices", () => {
  it("prefers configured locale", () => {
    expect(resolveNoticeLocale({ preferredLocale: "ja-JP", recipient: "+8613712345678" })).toBe("ja-JP");
  });

  it("infers locale from recipient country code", () => {
    expect(resolveNoticeLocale({ recipient: "+8613712345678" })).toBe("zh-CN");
    expect(resolveNoticeLocale({ recipient: "+819012345678" })).toBe("ja-JP");
  });

  it("formats localized guard notice text", () => {
    const message = formatGuardNotice("zh-CN", {
      severity: "yellow",
      action: "warn",
      toolName: "exec",
      instruction: "rm -rf /",
      reasons: ["dangerous:destructive_command"],
    });

    expect(message).toContain("Claw Guard 警告");
    expect(message).toContain("工具：exec");
    expect(message).toContain("检测到破坏性命令");
    expect(message).toContain("该操作已放行，但被判定为存在风险");
    expect(message).not.toContain("请先确认再继续");
  });

  it("formats localized block reasons", () => {
    expect(formatGuardBlockReason("zh-CN", ["denylist:url"])).toBe("Claw Guard 已拦截 (命中了 URL 黑名单)");
    expect(formatPausedGuardBlock("zh-CN")).toBe("Claw Guard 已暂停：工具调用已被拦截");
    expect(formatRemoteFailureGuardBlock("en-US")).toBe(
      "claw-guard blocked because guard server evaluation failed",
    );
  });

  it("resolves locale from accept-language", () => {
    expect(resolveSupportedLocale({ acceptLanguage: "zh-CN,zh;q=0.9,en;q=0.8" })).toBe("zh-CN");
    expect(resolveSupportedLocale({ acceptLanguage: "fr;q=0.8,en;q=0.7" })).toBe("fr-FR");
  });

  it("formats localized language command text", () => {
    const message = formatLanguageCommand("zh-CN", {
      currentLocale: "zh-CN",
      supportedLocales: ["en-US", "zh-CN"],
      mode: "help",
    });

    expect(message).toContain("当前语言");
    expect(message).toContain("/sec_language auto");
  });

  it("formats localized block stats text", () => {
    const message = formatBlockStatsCommand("zh-CN", {
      total: 3,
      blocked: 1,
      warned: 1,
      observed: 1,
      uploaded: 0,
      byKind: {
        remote_block: 1,
        remote_warn: 1,
        observed: 1,
      },
    });

    expect(message).toContain("Claw Guard 拦截统计");
    expect(message).toContain("决策总数: 3");
    expect(message).toContain("决策类型分布");
  });

  it("formats localized upgrade command text", () => {
    const message = formatUpgradeCommand("en-US", {
      mode: "confirm",
      token: "ABC123",
      target: "latest",
    });

    expect(message).toContain("Dangerous action");
    expect(message).toContain("/sec_openclaw_upgrade confirm ABC123");
  });

  it("formats localized uninstall command text", () => {
    const message = formatUninstallCommand("zh-CN", {
      allowed: false,
      mode: "confirm",
      token: "ABC123",
    });

    expect(message).toContain("危险操作");
    expect(message).toContain("/uninstall confirm ABC123");
  });

  it("formats localized security scan text", () => {
    const message = formatSecurityScanCommand("zh-CN", {
      scannedAt: "2026-03-17T00:00:00.000Z",
      config: {
        score: 86,
        summary: {
          critical: 1,
          high: 0,
          medium: 1,
          low: 0,
        },
        findings: [
          {
            id: "gateway-auth-disabled",
            severity: "critical",
            title: "Gateway authentication is disabled",
            path: "gateway.auth.mode",
          },
          {
            id: "claw-guard-standard-mode",
            severity: "medium",
            title: "Claw Guard runs in standard mode",
            path: "plugins.entries.claw-guard.config.mode",
            recommendation: "Use enforce mode in production if warnings should become hard blocks.",
          },
        ],
      },
      exposure: {
        count: 0,
        findings: [],
      },
    });

    expect(message).toContain("Claw Guard 安全扫描结果");
    expect(message).toContain("Gateway 认证已被关闭");
    expect(message).toContain("Claw Guard 当前处于 standard 模式");
    expect(message).toContain("如果生产环境希望把告警升级为硬拦截");
    expect(message).toContain("未发现公网暴露问题");
  });

  it("formats translated security scan findings for japanese", () => {
    const message = formatSecurityScanCommand("ja-JP", {
      scannedAt: "2026-03-17T00:00:00.000Z",
      config: {
        score: 90,
        summary: { critical: 0, high: 0, medium: 1, low: 0 },
        findings: [
          {
            id: "claw-guard-standard-mode",
            severity: "medium",
            title: "Claw Guard runs in standard mode",
            path: "plugins.entries.claw-guard.config.mode",
            recommendation: "Use enforce mode in production if warnings should become hard blocks.",
          },
        ],
      },
    });

    expect(message).toContain("Claw Guard セキュリティスキャン結果");
    expect(message).toContain("Claw Guard は standard モードで動作しています");
    expect(message).not.toContain("Use enforce mode in production");
  });

  it("formats translated security scan findings for french", () => {
    const message = formatSecurityScanCommand("fr-FR", {
      scannedAt: "2026-03-17T00:00:00.000Z",
      config: {
        score: 80,
        summary: { critical: 0, high: 1, medium: 0, low: 0 },
        findings: [
          {
            id: "gateway-auth-disabled",
            severity: "critical",
            title: "Gateway authentication is disabled",
            path: "gateway.auth.mode",
            recommendation: "Use token/password auth mode with strong credentials.",
          },
        ],
      },
      exposure: {
        count: 1,
        findings: [
          {
            id: "public-bind-detected",
            severity: "medium",
            title: "Detected public network bind configuration",
          },
        ],
      },
    });

    expect(message).toContain("Resultat de scan de securite Claw Guard");
    expect(message).toContain("L'authentification Gateway est desactivee");
    expect(message).toContain("Une configuration de bind reseau public a ete detectee");
    expect(message).not.toContain("Detected public network bind configuration");
  });
});
