import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard 고위험 경고" : "Claw Guard 경고";
  const action =
    message.action === "block"
      ? "이 작업은 안전을 위해 차단되었습니다."
      : "이 작업은 위험할 수 있습니다. 계속하기 전에 확인하세요.";
  const reasons = message.reasons.length > 0 ? message.reasons.join(", ") : "지정되지 않음";
  return [
    title,
    "",
    `도구: ${message.toolName}`,
    `요청: ${message.instruction}`,
    `사유: ${reasons}`,
    "",
    action,
  ].join("\n");
}

export const koKRCatalog: GuardNoticeCatalog = {
  locale: "ko-KR",
  formatGuardNotice: format,
};
