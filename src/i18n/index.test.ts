import { describe, expect, it } from "vitest";
import {
  formatGuardNotice,
  formatLanguageCommand,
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

  it("formats localized upgrade command text", () => {
    const message = formatUpgradeCommand("en-US", {
      mode: "confirm",
      token: "ABC123",
      target: "latest",
    });

    expect(message).toContain("Dangerous action");
    expect(message).toContain("/sec_openclaw_upgrade confirm ABC123");
  });
});
