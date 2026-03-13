import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard 高リスク警告" : "Claw Guard 警告";
  const action =
    message.action === "block"
      ? "この操作は安全のためブロックされました。"
      : "この操作はリスクありと判定されました。続行前に確認してください。";
  const reasons = message.reasons.length > 0 ? message.reasons.join("、") : "未指定";
  return [
    title,
    "",
    `ツール: ${message.toolName}`,
    `リクエスト: ${message.instruction}`,
    `理由: ${reasons}`,
    "",
    action,
  ].join("\n");
}

export const jaJPCatalog: GuardNoticeCatalog = {
  locale: "ja-JP",
  formatGuardNotice: format,
};
