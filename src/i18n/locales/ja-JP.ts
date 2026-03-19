import type { GuardNoticeCatalog, GuardNoticeMessage } from "../types.js";
import { createBlockStatsFormatter } from "../block-stats.js";
import { createLocalizedSecurityScanFormatter } from "../security-scan.js";

function format(message: GuardNoticeMessage): string {
  const title = message.severity === "red" ? "Claw Guard 高リスク警告" : "Claw Guard 警告";
  const action =
    message.action === "block"
      ? "この操作は安全のためブロックされました。"
      : "この操作は許可されましたが、リスクありと判定されました。上記の警告内容に注意してください。";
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
  formatBlockStatsCommand: createBlockStatsFormatter({
    title: "Claw Guard ブロック統計",
    total: "総判定数",
    blocked: "ブロック",
    warned: "警告",
    observed: "観測のみ",
    uploaded: "リモート送信",
    byKind: "判定タイプ",
    noKinds: "判定記録はありません。",
  }),
  formatUninstallCommand(message) {
    return message.mode === "confirm"
      ? [
          "危険な操作です。OpenClaw をアンインストールし、CLI の削除も試みます。",
          "続行するには 60 秒以内に次を実行してください:",
          `/uninstall confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "確認引数が無効です。先に /uninstall を実行して確認コードを取得してください。"
        : message.mode === "expired"
          ? "確認コードの有効期限が切れました。/uninstall を再実行してください。"
          : message.mode === "invalid_token"
            ? "確認コードが違います。直近の /uninstall が返したコードを使ってください。"
            : message.mode === "launch_started"
              ? [
                  "アンインストール処理をバックグラウンドで開始しました。OpenClaw は数秒以内に切断される可能性があります。",
                  "既定の動作: service/state/workspace/app を削除し、その後 CLI の削除を試行します。",
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/uninstall は Windows、macOS、Linux でのみサポートされます。"
                : `アンインストールの開始に失敗しました: ${message.error ?? "不明なエラー"}`;
  },
  formatSecurityScanCommand: createLocalizedSecurityScanFormatter("ja-JP", {
    title: "Claw Guard セキュリティスキャン結果",
    scannedAt: "スキャン時刻",
    configTitle: "設定セキュリティ",
    exposureTitle: "公開露出",
    score: "スコア",
    summary: "概要",
    findings: "検出数",
    noFindings: "公開露出の問題は見つかりませんでした。",
    clean: "設定セキュリティの問題は見つかりませんでした。",
    details: "詳細",
    recommendation: "推奨対応",
    path: "パス",
    severity: {
      critical: "重大",
      high: "高",
      medium: "中",
      low: "低",
    },
  }),
  formatLanguageCommand(message) {
    if (message.mode === "help") {
      return [
        `現在の言語: ${message.currentLocale ?? "auto"}`,
        `対応言語: ${message.supportedLocales.join(", ")}`,
        "使い方:",
        "/sec_language",
        "/sec_language auto",
        "/sec_language <locale>",
      ].join("\n");
    }
    if (message.mode === "invalid") {
      return [
        `無効な言語: ${message.requestedLocale ?? ""}`,
        `対応言語: ${message.supportedLocales.join(", ")}`,
      ].join("\n");
    }
    if (message.mode === "auto") {
      return [
        "通知言語: 自動",
        `保存済み言語: ${message.savedLocale ?? "auto"}`,
      ].join("\n");
    }
    return [
      `通知言語: ${message.requestedLocale ?? message.savedLocale ?? "ja-JP"}`,
      `保存済み言語: ${message.savedLocale ?? message.requestedLocale ?? "ja-JP"}`,
    ].join("\n");
  },
  formatUpgradeCommand(message) {
    return message.mode === "confirm"
      ? [
          "危険な操作です。OpenClaw を更新して Gateway を再起動するため、現在のセッションは数秒以内に切断される可能性があります。",
          `対象バージョン: ${message.target ?? "latest"}`,
          "続行するには 60 秒以内に次を実行してください:",
          `/sec_openclaw_upgrade confirm ${message.token ?? ""}`,
        ].join("\n")
      : message.mode === "invalid_args"
        ? "確認引数が無効です。先に /sec_openclaw_upgrade を実行して確認コードを取得してください。"
        : message.mode === "expired"
          ? "確認コードの有効期限が切れました。/sec_openclaw_upgrade を再実行してください。"
          : message.mode === "invalid_token"
            ? "確認コードが違います。直近の /sec_openclaw_upgrade が返したコードを使ってください。"
            : message.mode === "launch_started"
              ? [
                  "アップグレード処理をバックグラウンドで開始しました。Gateway は数秒以内に再起動し、現在のセッションは切断される可能性があります。",
                  `対象バージョン: ${message.target ?? "latest"}`,
                  `config_backup: ${message.backupPath ?? "unavailable"}`,
                  `log: ${message.logPath ?? "unavailable"}`,
                ].join("\n")
              : message.mode === "unsupported_platform"
                ? "/sec_openclaw_upgrade は Windows、macOS、Linux でのみサポートされます。"
                : message.mode === "launch_in_progress"
                  ? "すでにアップグレード処理を開始中です。少し待ってから再試行してください。"
                  : `アップグレードの開始に失敗しました: ${message.error ?? "不明なエラー"}`;
  },
};
