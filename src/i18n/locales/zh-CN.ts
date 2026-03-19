import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard 高风险警告" : "Claw Guard 警告";
  const action =
    message.action === "block"
      ? "该操作已被安全策略拦截。"
      : "该操作已放行，但被判定为存在风险，请留意上述告警信息。";
  const reasons = message.reasons.length > 0 ? message.reasons.join("，") : "未说明";
  return [
    title,
    "",
    `工具：${message.toolName}`,
    `请求：${message.instruction}`,
    `原因：${reasons}`,
    "",
    action,
  ].join("\n");
}

export const zhCNCatalog: GuardNoticeCatalog = {
  locale: "zh-CN",
  formatGuardNotice: format,
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Claw Guard 拦截统计",
    total: "决策总数",
    blocked: "已拦截",
    warned: "已告警",
    observed: "仅观察",
    uploaded: "远程上报",
    byKind: "决策类型分布",
    noKinds: "未找到决策记录。",
  }),
  formatUninstallCommand(message) {
    if (message.mode === "confirm") {
      return [
        "危险操作：这会卸载 OpenClaw，并默认尝试删除 CLI。",
        "如需继续，请在 60 秒内执行：",
        `/uninstall confirm ${message.token ?? ""}`,
      ].join("\n");
    }
    if (message.mode === "invalid_args") {
      return "确认参数无效。请先执行 /uninstall 获取确认码。";
    }
    if (message.mode === "expired") {
      return "确认码已过期。请重新执行 /uninstall 获取新的确认码。";
    }
    if (message.mode === "invalid_token") {
      return "确认码错误。请使用最近一次 /uninstall 返回的确认码。";
    }
    if (message.mode === "launch_started") {
      return [
        "卸载任务已在后台启动，OpenClaw 会在几秒内断开连接。",
        "默认行为：官方卸载 service/state/workspace/app，额外停止残留 gateway 进程，并仅在 CLI 看起来像包管理器全局安装时自动删除它。",
        `log: ${message.logPath ?? "unavailable"}`,
      ].join("\n");
    }
    if (message.mode === "unsupported_platform") {
      return "/uninstall 仅支持 Windows、macOS 和 Linux。";
    }
    return `启动卸载失败：${message.error ?? "未知错误"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("zh-CN", {
    title: "Claw Guard 安全扫描结果",
    scannedAt: "扫描时间",
    configTitle: "配置安全",
    exposureTitle: "公网暴露",
    score: "评分",
    summary: "摘要",
    findings: "发现问题数",
    noFindings: "未发现公网暴露问题。",
    clean: "未发现配置安全问题。",
    details: "详情",
    recommendation: "建议",
    path: "位置",
    severity: {
      critical: "严重",
      high: "高",
      medium: "中",
      low: "低",
    },
  }),
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `当前语言：${message.currentLocale ?? "auto"}`,
        `支持语言：${message.supportedLocales.join("、")}`,
        "用法：",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `无效语言：${message.requestedLocale ?? ""}`,
        `支持语言：${message.supportedLocales.join("、")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "告警语言：自动",
        `已保存语言：${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `告警语言：${message.requestedLocale ?? message.savedLocale ?? "zh-CN"}`,
      `已保存语言：${message.savedLocale ?? message.requestedLocale ?? "zh-CN"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    if (message.mode === "confirm") {
      return [
        "危险操作：这会升级 OpenClaw 并重启 Gateway，当前会话可能在几秒内断开。",
        `目标版本：${message.target ?? "latest"}`,
        "如需继续，请在 60 秒内执行：",
        `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
      ].join("\n");
    }
    if (message.mode === "invalid_args") {
      return "确认参数无效。请先执行 /sec_openclaw_upgrade 获取确认码。";
    }
    if (message.mode === "expired") {
      return "确认码已过期。请重新执行 /sec_openclaw_upgrade 获取新的确认码。";
    }
    if (message.mode === "invalid_token") {
      return "确认码错误。请使用最近一次 /sec_openclaw_upgrade 返回的确认码。";
    }
    if (message.mode === "launch_started") {
      return [
        "升级任务已在后台启动，Gateway 会在几秒内重启，当前会话可能断开。",
        `目标版本: ${message.target ?? "latest"}`,
        `config_backup: ${message.backupPath ?? "unavailable"}`,
        `log: ${message.logPath ?? "unavailable"}`,
      ].join("\n");
    }
    if (message.mode === "unsupported_platform") {
      return "/sec_openclaw_upgrade 仅支持 Windows、macOS 和 Linux。";
    }
    if (message.mode === "launch_in_progress") {
      return "已有升级任务正在启动中，请稍后再试。";
    }
    return `启动升级失败: ${message.error ?? "未知错误"}`;
  },
};
