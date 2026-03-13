import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard 高风险警告" : "Claw Guard 警告";
  const action =
    message.action === "block"
      ? "该操作已被安全策略拦截。"
      : "该操作被判定为存在风险，请先确认再继续。";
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
};
