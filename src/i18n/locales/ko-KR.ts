import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard 고위험 경고" : "Claw Guard 경고";
  const action =
    message.action === "block"
      ? "이 작업은 안전을 위해 차단되었습니다."
      : "이 작업은 허용되었지만 위험할 수 있습니다. 위 경고 내용을 주의해서 확인하세요.";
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
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Claw Guard 차단 통계",
    total: "전체 판단 수",
    blocked: "차단",
    warned: "경고",
    observed: "관찰만 함",
    uploaded: "원격 업로드",
    byKind: "판단 유형",
    noKinds: "판단 기록이 없습니다.",
  }),
  formatUninstallCommand(message) {
    return message.mode === "confirm"
      ? [
          "위험한 작업입니다. OpenClaw를 제거하고 CLI 삭제도 시도합니다.",
          "계속하려면 60초 안에 다음을 실행하세요:",
          `/uninstall confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "확인 인수가 잘못되었습니다. 먼저 /uninstall 을 실행해 확인 코드를 받으세요."
        : message.mode === "expired"
          ? "확인 코드가 만료되었습니다. /uninstall 을 다시 실행하세요."
          : message.mode === "invalid_token"
            ? "확인 코드가 올바르지 않습니다. 가장 최근 /uninstall 이 반환한 코드를 사용하세요."
            : message.mode === "launch_started"
              ? [
                  "백그라운드에서 제거 작업을 시작했습니다. OpenClaw 연결이 몇 초 안에 끊길 수 있습니다.",
                  "기본 동작: service/state/workspace/app 제거 후 CLI 삭제를 시도합니다.",
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/uninstall 은 Windows, macOS, Linux 에서만 지원됩니다."
                : `제거 시작 실패: ${message.error ?? "알 수 없는 오류"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("ko-KR", {
    title: "Claw Guard 보안 스캔 결과",
    scannedAt: "스캔 시각",
    configTitle: "설정 보안",
    exposureTitle: "공개 노출",
    score: "점수",
    summary: "요약",
    findings: "탐지 수",
    noFindings: "공개 노출 문제를 찾지 못했습니다.",
    clean: "설정 보안 문제를 찾지 못했습니다.",
    details: "세부 사항",
    recommendation: "권장 조치",
    path: "경로",
    severity: {
      critical: "치명적",
      high: "높음",
      medium: "보통",
      low: "낮음",
    },
  }),
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `현재 언어: ${message.currentLocale ?? "auto"}`,
        `지원 언어: ${message.supportedLocales.join(", ")}`,
        "사용법:",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `잘못된 언어: ${message.requestedLocale ?? ""}`,
        `지원 언어: ${message.supportedLocales.join(", ")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "알림 언어: 자동",
        `저장된 언어: ${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `알림 언어: ${message.requestedLocale ?? message.savedLocale ?? "ko-KR"}`,
      `저장된 언어: ${message.savedLocale ?? message.requestedLocale ?? "ko-KR"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    return message.mode === "confirm"
      ? [
          "위험한 작업입니다. OpenClaw를 업그레이드하고 Gateway를 재시작하므로 현재 세션이 몇 초 안에 끊길 수 있습니다.",
          `대상 버전: ${message.target ?? "latest"}`,
          "계속하려면 60초 안에 다음을 실행하세요:",
          `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "확인 인수가 잘못되었습니다. 먼저 /sec_openclaw_upgrade 를 실행해 확인 코드를 받으세요."
        : message.mode === "expired"
          ? "확인 코드가 만료되었습니다. /sec_openclaw_upgrade 를 다시 실행하세요."
          : message.mode === "invalid_token"
            ? "확인 코드가 올바르지 않습니다. 가장 최근 /sec_openclaw_upgrade 가 반환한 코드를 사용하세요."
            : message.mode === "launch_started"
              ? [
                  "업그레이드를 백그라운드에서 시작했습니다. Gateway가 몇 초 안에 재시작되며 현재 세션이 끊길 수 있습니다.",
                  `대상 버전: ${message.target ?? "latest"}`,
                  `config_backup: ${message.backupPath ?? "unavailable"}`,
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/sec_openclaw_upgrade 는 Windows, macOS, Linux에서만 지원됩니다."
                : message.mode === "launch_in_progress"
                  ? "이미 업그레이드 작업을 시작하는 중입니다. 잠시 후 다시 시도하세요."
                  : `업그레이드 시작 실패: ${message.error ?? "알 수 없는 오류"}`;
  },
};
