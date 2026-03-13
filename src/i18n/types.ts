export type SupportedLocale =
  | "en-US"
  | "zh-CN"
  | "ja-JP"
  | "ko-KR"
  | "fr-FR"
  | "de-DE"
  | "es-ES"
  | "ru-RU";

export type GuardNoticeSeverity = "yellow" | "red";

export type GuardNoticeMessage = {
  severity: GuardNoticeSeverity;
  action: "warn" | "block";
  toolName: string;
  instruction: string;
  reasons: string[];
};

export type GuardNoticeCatalog = {
  locale: SupportedLocale;
  formatGuardNotice: (message: GuardNoticeMessage) => string;
};
