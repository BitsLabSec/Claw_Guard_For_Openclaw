import type { ConfigSecurityFinding, ConfigSecuritySeverity, ConfigSecuritySummary } from "../config-security/types.js";
import type { ExposureFinding } from "../exposure/types.js";
import type { SupportedLocale } from "./types.js";

export type SecurityScanCommandResult = {
  ok?: boolean;
  scannedAt?: string;
  config?: {
    scannedAt?: string;
    score?: number;
    summary?: ConfigSecuritySummary;
    findings?: ConfigSecurityFinding[];
  };
  exposure?: {
    count?: number;
    findings?: ExposureFinding[];
  };
};

type SecurityScanLabels = {
  title: string;
  scannedAt: string;
  configTitle: string;
  exposureTitle: string;
  score: string;
  summary: string;
  findings: string;
  noFindings: string;
  clean: string;
  details: string;
  recommendation: string;
  path: string;
  severity: Record<ConfigSecuritySeverity, string>;
};

type SecurityScanTranslator = {
  translateConfigFinding?: (finding: ConfigSecurityFinding) => ConfigSecurityFinding;
  translateExposureFinding?: (finding: ExposureFinding) => ExposureFinding;
};

function formatSummary(labels: SecurityScanLabels, summary: ConfigSecuritySummary | undefined): string {
  const value = summary ?? { critical: 0, high: 0, medium: 0, low: 0 };
  return [
    `${labels.severity.critical}: ${value.critical}`,
    `${labels.severity.high}: ${value.high}`,
    `${labels.severity.medium}: ${value.medium}`,
    `${labels.severity.low}: ${value.low}`,
  ].join(", ");
}

function formatConfigFinding(
  labels: SecurityScanLabels,
  finding: ConfigSecurityFinding,
  translateConfigFinding: SecurityScanTranslator["translateConfigFinding"],
): string {
  const localized = translateConfigFinding ? translateConfigFinding(finding) : finding;
  const lines = [`- [${labels.severity[localized.severity]}] ${localized.title}`];
  if (localized.path) {
    lines.push(`  ${labels.path}: ${localized.path}`);
  }
  if (localized.details) {
    lines.push(`  ${labels.details}: ${localized.details}`);
  }
  if (localized.recommendation) {
    lines.push(`  ${labels.recommendation}: ${localized.recommendation}`);
  }
  return lines.join("\n");
}

function formatExposureFinding(
  labels: SecurityScanLabels,
  finding: ExposureFinding,
  translateExposureFinding: SecurityScanTranslator["translateExposureFinding"],
): string {
  const localized = translateExposureFinding ? translateExposureFinding(finding) : finding;
  const lines = [`- [${labels.severity[localized.severity]}] ${localized.title}`];
  if (localized.details) {
    lines.push(`  ${labels.details}: ${localized.details}`);
  }
  return lines.join("\n");
}

// Keep command replies readable in chat by summarizing scanners into plain text instead of raw JSON.
export function formatSecurityScanText(
  labels: SecurityScanLabels,
  result: SecurityScanCommandResult,
  translator: SecurityScanTranslator = {},
): string {
  const configFindings = result.config?.findings ?? [];
  const lines = [labels.title];

  if (result.scannedAt) {
    lines.push(`${labels.scannedAt}: ${result.scannedAt}`);
  }

  lines.push("");
  lines.push(labels.configTitle);
  lines.push(`${labels.score}: ${result.config?.score ?? 0}/100`);
  lines.push(`${labels.summary}: ${formatSummary(labels, result.config?.summary)}`);
  if (configFindings.length === 0) {
    lines.push(labels.clean);
  } else {
    lines.push(`${labels.findings}: ${configFindings.length}`);
    lines.push(
      configFindings
        .map((finding) => formatConfigFinding(labels, finding, translator.translateConfigFinding))
        .join("\n"),
    );
  }

  if (result.exposure) {
    const exposureFindings = result.exposure.findings ?? [];
    lines.push("");
    lines.push(labels.exposureTitle);
    if (exposureFindings.length === 0) {
      lines.push(labels.noFindings);
    } else {
      lines.push(`${labels.findings}: ${exposureFindings.length}`);
      lines.push(
        exposureFindings
          .map((finding) => formatExposureFinding(labels, finding, translator.translateExposureFinding))
          .join("\n"),
      );
    }
  }

  return lines.join("\n");
}

function matchChannelFinding(id: string, prefix: string): string | undefined {
  return id.startsWith(prefix) ? id.slice(prefix.length) : undefined;
}

type LocalizedConfigFinding = Partial<ConfigSecurityFinding>;
type LocalizedExposureFinding = Partial<ExposureFinding>;

type SecurityFindingCatalog = {
  config: Record<string, LocalizedConfigFinding>;
  exposure: Record<string, LocalizedExposureFinding>;
  dynamic: {
    groupPolicyOpen: (channel: string) => LocalizedConfigFinding;
    dmOpenWildcard: (channel: string) => LocalizedConfigFinding;
  };
};

const zhCatalog: SecurityFindingCatalog = {
  config: {
    "cfg-not-object": {
      title: "OpenClaw 配置缺失或格式错误",
      details: "扫描器无法解析当前加载的配置对象。",
      recommendation: "请检查 openclaw.json，然后重新执行 /sec_scan。",
    },
    "gateway-public-bind": {
      title: "Gateway 监听到了公网网卡",
      recommendation: '除非确有必要，否则请将 gateway.bind 改为 "loopback"。',
    },
    "gateway-auth-weak-on-non-loopback": {
      title: "Gateway 对外暴露时没有配置强认证",
      details: "当 bind 不是 loopback 时，必须配置高强度 token 或 password。",
      recommendation: "请启用认证，并设置足够强的 token 或 password。",
    },
    "gateway-auth-disabled": {
      title: "Gateway 认证已被关闭",
      recommendation: "请改用 token 或 password 认证，并使用强凭据。",
    },
    "control-ui-device-auth-disabled": {
      title: "Control UI 设备认证已被关闭",
      recommendation: "除紧急短时排障外，不要关闭设备认证。",
    },
    "control-ui-insecure-auth-enabled": {
      title: "Control UI 已允许不安全认证",
      recommendation: "请设置 allowInsecureAuth=false，并使用 HTTPS 或仅限本机访问。",
    },
    "hooks-token-weak": {
      title: "Gateway hooks 已启用，但 token 强度不足",
      recommendation: "请为 hooks.token 配置足够长且随机的密钥。",
    },
    "tailscale-funnel-weak-auth": {
      title: "Tailscale funnel 已开启，但 Gateway 认证强度不足",
      recommendation: "先配置强认证，再启用 funnel 对外暴露。",
    },
    "remote-direct-insecure-ws": {
      title: "Gateway 远程直连使用了不安全的 ws://",
      recommendation: "在 localhost 之外，请将 gateway.remote.url 改为 wss://。",
    },
    "commands-access-groups-disabled": {
      title: "命令访问分组已关闭",
      recommendation: "请设置 commands.useAccessGroups=true 以收紧访问边界。",
    },
    "commands-bash-elevated-wildcard": {
      title: "已启用 bash 命令，并且提权白名单包含通配符",
      recommendation: "请把 allowFrom 从通配符改为明确的可信身份列表。",
    },
    "commands-config-writable-channel": {
      title: "配置写入命令暴露给了已启用渠道",
      recommendation: "请关闭 commands.config，或把不可信渠道的 configWrites 设为 false。",
    },
    "logging-redact-sensitive-off": {
      title: "日志敏感信息脱敏已关闭",
      recommendation: "请开启敏感信息脱敏，降低凭据泄露风险。",
    },
    "claw-guard-disabled": {
      title: "Claw Guard 插件入口已被禁用",
      recommendation: "请在 OpenClaw 配置中重新启用 Claw Guard 插件入口。",
    },
    "claw-guard-feature-disabled": {
      title: "Claw Guard 运行时防护已关闭",
      recommendation: "请设置 claw-guard config.enabled=true 以启用防护。",
    },
    "claw-guard-ignore-mode": {
      title: "Claw Guard 当前处于 ignore 模式",
      recommendation: "生产环境建议使用 standard 或 enforce 模式以启用本地防护。",
    },
    "claw-guard-standard-mode": {
      title: "Claw Guard 当前处于 standard 模式",
      recommendation: "如果生产环境希望把告警升级为硬拦截，建议切换到 enforce 模式。",
    },
    "claw-guard-allow-wildcard": {
      title: "Claw Guard 白名单中存在通配符",
      recommendation: "请移除通配符白名单，并将规则收紧到明确范围。",
    },
    "claw-guard-install-intercept-disabled": {
      title: "安装操作拦截已关闭",
      recommendation: "请开启安装操作拦截，降低供应链风险。",
    },
    "plugins-load-path-risky": {
      title: "插件加载路径包含相对目录或临时目录",
      recommendation: "请改用稳定的绝对路径，并避免临时目录。",
    },
    "plaintext-model-api-keys-in-config": {
      title: "检测到配置文件中直接存放模型 API Key",
      recommendation: "如需更安全的共享、备份和运维流程，建议迁移到 env/file/exec SecretRef。",
    },
    "plaintext-secrets-in-config": {
      title: "检测到配置文件中存在明文密钥",
      recommendation: "请把密钥迁移到环境变量，并保持配置文件不含敏感值。",
    },
    "config-file-permissions-too-open": {
      title: "OpenClaw 配置文件权限过宽",
      recommendation: "请把文件权限收紧到仅所有者可读写，例如 600。",
    },
  },
  exposure: {
    "public-bind-detected": {
      title: "检测到配置中存在公网监听",
    },
    "insecure-http-detected": {
      title: "检测到配置中存在非 TLS 的 HTTP 地址",
    },
  },
  dynamic: {
    groupPolicyOpen: (channel) => ({
      title: `渠道 ${channel} 允许开放群组访问`,
      recommendation: "生产环境建议改为 allowlist 或 restricted 群组策略。",
    }),
    dmOpenWildcard: (channel) => ({
      title: `渠道 ${channel} 允许任意来源发起私聊`,
      recommendation: "请移除通配符 allowFrom，改为明确的发送者白名单。",
    }),
  },
};

const jaCatalog: SecurityFindingCatalog = {
  config: {
    "cfg-not-object": { title: "OpenClaw 設定が欠落しているか不正です", details: "スキャナが現在の設定オブジェクトを解析できませんでした。", recommendation: "openclaw.json を確認してから /sec_scan を再実行してください。" },
    "gateway-public-bind": { title: "Gateway が公開ネットワークにバインドされています", recommendation: '必要がない限り gateway.bind を "loopback" にしてください。' },
    "gateway-auth-weak-on-non-loopback": { title: "公開バインド時の Gateway 認証が弱すぎます", details: "bind が loopback でない場合は強力な token または password が必要です。", recommendation: "認証を有効にし、十分に強い token または password を設定してください。" },
    "gateway-auth-disabled": { title: "Gateway 認証が無効です", recommendation: "token または password 認証を有効にし、強力な認証情報を使ってください。" },
    "control-ui-device-auth-disabled": { title: "Control UI のデバイス認証が無効です", recommendation: "緊急時の短時間トラブルシュート以外では無効化しないでください。" },
    "control-ui-insecure-auth-enabled": { title: "Control UI で安全でない認証が許可されています", recommendation: "allowInsecureAuth=false を設定し、HTTPS またはローカルアクセスに限定してください。" },
    "hooks-token-weak": { title: "Gateway hooks は有効ですが token が弱いです", recommendation: "hooks.token に十分に長くランダムな秘密値を設定してください。" },
    "tailscale-funnel-weak-auth": { title: "Tailscale funnel は有効ですが Gateway 認証が弱いです", recommendation: "公開前に強力な認証を設定してください。" },
    "remote-direct-insecure-ws": { title: "Gateway リモート直結で安全でない ws:// が使われています", recommendation: "localhost 以外では gateway.remote.url を wss:// にしてください。" },
    "commands-access-groups-disabled": { title: "コマンドのアクセスグループが無効です", recommendation: "境界を引き締めるため commands.useAccessGroups=true を設定してください。" },
    "commands-bash-elevated-wildcard": { title: "bash コマンドが有効で、昇格 allowlist にワイルドカードがあります", recommendation: "allowFrom のワイルドカードを信頼できる送信者一覧に置き換えてください。" },
    "commands-config-writable-channel": { title: "設定書き込みコマンドが有効なチャネルに公開されています", recommendation: "commands.config を無効にするか、信頼できないチャネルで configWrites=false にしてください。" },
    "logging-redact-sensitive-off": { title: "ログの機密情報マスキングが無効です", recommendation: "認証情報漏えいリスクを下げるため機密情報マスキングを有効にしてください。" },
    "claw-guard-disabled": { title: "Claw Guard プラグインエントリが無効です", recommendation: "OpenClaw 設定で Claw Guard プラグインエントリを有効にしてください。" },
    "claw-guard-feature-disabled": { title: "Claw Guard の実行時保護が無効です", recommendation: "保護を有効にするには claw-guard config.enabled=true を設定してください。" },
    "claw-guard-ignore-mode": { title: "Claw Guard は ignore モードで動作しています", recommendation: "本番では standard または enforce モードを使用してローカル保護を有効にしてください。" },
    "claw-guard-standard-mode": { title: "Claw Guard は standard モードで動作しています", recommendation: "警告を強制ブロックにしたい本番環境では enforce モードを使用してください。" },
    "claw-guard-allow-wildcard": { title: "Claw Guard の allowlist にワイルドカードがあります", recommendation: "ワイルドカードを削除し、ルール範囲を明確に絞ってください。" },
    "claw-guard-install-intercept-disabled": { title: "インストール操作のインターセプトが無効です", recommendation: "サプライチェーンリスクを下げるためインストール操作のインターセプトを有効にしてください。" },
    "plugins-load-path-risky": { title: "プラグイン読み込みパスに相対パスまたは一時パスが含まれています", recommendation: "安定した絶対パスを使用し、一時ディレクトリは避けてください。" },
    "plaintext-model-api-keys-in-config": { title: "設定にモデル API Key が直接保存されています", recommendation: "共有・バックアップ・運用の安全性を高めるには env/file/exec SecretRef への移行を推奨します。" },
    "plaintext-secrets-in-config": { title: "設定に平文の秘密情報が保存されています", recommendation: "秘密情報は環境変数へ移し、設定ファイルをサニタイズしてください。" },
    "config-file-permissions-too-open": { title: "OpenClaw 設定ファイルの権限が広すぎます", recommendation: "権限を所有者のみの読み書きに制限してください。例: 600。" },
  },
  exposure: {
    "public-bind-detected": { title: "設定に公開ネットワーク bind が検出されました" },
    "insecure-http-detected": { title: "設定に TLS なしの HTTP エンドポイントが検出されました" },
  },
  dynamic: {
    groupPolicyOpen: (channel) => ({ title: `チャネル ${channel} はグループを公開アクセスにしています`, recommendation: "本番チャネルでは allowlist または restricted を推奨します。" }),
    dmOpenWildcard: (channel) => ({ title: `チャネル ${channel} はワイルドカードで DM を許可しています`, recommendation: "allowFrom のワイルドカードを明示的な送信者 allowlist に置き換えてください。" }),
  },
};

const koCatalog: SecurityFindingCatalog = {
  config: {
    "cfg-not-object": { title: "OpenClaw 설정이 없거나 형식이 잘못되었습니다", details: "스캐너가 현재 로드된 설정 객체를 해석하지 못했습니다.", recommendation: "openclaw.json 을 확인한 뒤 /sec_scan 을 다시 실행하세요." },
    "gateway-public-bind": { title: "Gateway 가 공용 네트워크 인터페이스에 바인딩되어 있습니다", recommendation: '정말 필요하지 않다면 gateway.bind 를 "loopback" 으로 설정하세요.' },
    "gateway-auth-weak-on-non-loopback": { title: "비루프백 Gateway 노출에 강한 인증이 없습니다", details: "bind 가 loopback 이 아닐 때는 강한 token 또는 password 가 필요합니다.", recommendation: "인증을 켜고 충분히 강한 token 또는 password 를 설정하세요." },
    "gateway-auth-disabled": { title: "Gateway 인증이 비활성화되어 있습니다", recommendation: "token 또는 password 인증을 사용하고 강한 자격 증명을 설정하세요." },
    "control-ui-device-auth-disabled": { title: "Control UI 장치 인증이 비활성화되어 있습니다", recommendation: "긴급한 단기 장애 대응이 아니면 비활성화하지 마세요." },
    "control-ui-insecure-auth-enabled": { title: "Control UI 에서 안전하지 않은 인증이 허용됩니다", recommendation: "allowInsecureAuth=false 로 설정하고 HTTPS 또는 로컬 접근만 허용하세요." },
    "hooks-token-weak": { title: "Gateway hooks 가 활성화되어 있지만 token 강도가 약합니다", recommendation: "hooks.token 에 충분히 길고 무작위한 비밀 값을 설정하세요." },
    "tailscale-funnel-weak-auth": { title: "Tailscale funnel 이 켜져 있지만 Gateway 인증이 약합니다", recommendation: "외부 노출 전에 강한 인증을 먼저 설정하세요." },
    "remote-direct-insecure-ws": { title: "Gateway 원격 직접 연결에 안전하지 않은 ws:// 가 사용됩니다", recommendation: "localhost 외부에서는 gateway.remote.url 을 wss:// 로 변경하세요." },
    "commands-access-groups-disabled": { title: "명령 접근 그룹이 비활성화되어 있습니다", recommendation: "경계를 강화하려면 commands.useAccessGroups=true 로 설정하세요." },
    "commands-bash-elevated-wildcard": { title: "bash 명령이 활성화되어 있고 상승 권한 allowlist 에 와일드카드가 있습니다", recommendation: "allowFrom 의 와일드카드를 신뢰된 발신자 목록으로 바꾸세요." },
    "commands-config-writable-channel": { title: "설정 쓰기 명령이 활성화된 채널에 노출되어 있습니다", recommendation: "commands.config 를 끄거나 신뢰되지 않는 채널에서 configWrites=false 로 설정하세요." },
    "logging-redact-sensitive-off": { title: "로그 민감정보 마스킹이 비활성화되어 있습니다", recommendation: "자격 증명 유출 위험을 줄이려면 민감정보 마스킹을 활성화하세요." },
    "claw-guard-disabled": { title: "Claw Guard 플러그인 엔트리가 비활성화되어 있습니다", recommendation: "OpenClaw 설정에서 Claw Guard 플러그인 엔트리를 다시 활성화하세요." },
    "claw-guard-feature-disabled": { title: "Claw Guard 런타임 보호가 비활성화되어 있습니다", recommendation: "보호를 켜려면 claw-guard config.enabled=true 로 설정하세요." },
    "claw-guard-ignore-mode": { title: "Claw Guard 가 ignore 모드로 실행 중입니다", recommendation: "운영 환경에서는 standard 또는 enforce 모드를 사용해 로컬 보호를 활성화하세요." },
    "claw-guard-standard-mode": { title: "Claw Guard 가 standard 모드로 실행 중입니다", recommendation: "경고를 실제 차단으로 승격하려면 운영 환경에서 enforce 모드를 사용하세요." },
    "claw-guard-allow-wildcard": { title: "Claw Guard allowlist 에 와일드카드가 있습니다", recommendation: "와일드카드를 제거하고 규칙 범위를 명확하게 좁히세요." },
    "claw-guard-install-intercept-disabled": { title: "설치 작업 인터셉트가 비활성화되어 있습니다", recommendation: "공급망 위험을 줄이려면 설치 작업 인터셉트를 활성화하세요." },
    "plugins-load-path-risky": { title: "플러그인 로드 경로에 상대 경로나 임시 경로가 포함됩니다", recommendation: "안정적인 절대 경로를 사용하고 임시 디렉터리는 피하세요." },
    "plaintext-model-api-keys-in-config": { title: "설정 파일에 모델 API Key 가 직접 저장되어 있습니다", recommendation: "공유, 백업, 운영 위생을 더 안전하게 하려면 env/file/exec SecretRef 로 옮기세요." },
    "plaintext-secrets-in-config": { title: "설정 파일에 평문 비밀값이 저장되어 있습니다", recommendation: "비밀값을 환경 변수로 옮기고 설정 파일에서 민감값을 제거하세요." },
    "config-file-permissions-too-open": { title: "OpenClaw 설정 파일 권한이 너무 넓습니다", recommendation: "파일 권한을 소유자 전용 읽기/쓰기로 제한하세요. 예: 600." },
  },
  exposure: {
    "public-bind-detected": { title: "설정에서 공용 네트워크 바인드가 감지되었습니다" },
    "insecure-http-detected": { title: "설정에서 TLS 없는 HTTP 엔드포인트가 감지되었습니다" },
  },
  dynamic: {
    groupPolicyOpen: (channel) => ({ title: `채널 ${channel} 이(가) 공개 그룹 접근을 허용합니다`, recommendation: "운영 채널에서는 allowlist 또는 restricted 정책을 권장합니다." }),
    dmOpenWildcard: (channel) => ({ title: `채널 ${channel} 이(가) 와일드카드로 DM 을 허용합니다`, recommendation: "allowFrom 의 와일드카드를 명시적 발신자 allowlist 로 바꾸세요." }),
  },
};

const frCatalog: SecurityFindingCatalog = {
  config: {
    "cfg-not-object": { title: "La configuration OpenClaw est absente ou invalide", details: "Le scanner n'a pas pu analyser l'objet de configuration charge.", recommendation: "Verifiez openclaw.json puis relancez /sec_scan." },
    "gateway-public-bind": { title: "Gateway ecoute sur une interface reseau publique", recommendation: 'Utilisez "loopback" pour gateway.bind sauf besoin explicite.' },
    "gateway-auth-weak-on-non-loopback": { title: "Gateway est expose sans authentification forte hors loopback", details: "Quand bind n'est pas loopback, un token ou mot de passe fort est requis.", recommendation: "Activez l'authentification et configurez un token ou mot de passe suffisamment fort." },
    "gateway-auth-disabled": { title: "L'authentification Gateway est desactivee", recommendation: "Utilisez une authentification par token ou mot de passe avec des identifiants forts." },
    "control-ui-device-auth-disabled": { title: "L'authentification appareil du Control UI est desactivee", recommendation: "Ne la desactivez pas en dehors d'un depannage d'urgence et de courte duree." },
    "control-ui-insecure-auth-enabled": { title: "Le Control UI autorise une authentification non securisee", recommendation: "Definissez allowInsecureAuth=false et utilisez HTTPS ou un acces uniquement local." },
    "hooks-token-weak": { title: "Gateway hooks est active mais le token est trop faible", recommendation: "Definissez une valeur longue et aleatoire pour hooks.token." },
    "tailscale-funnel-weak-auth": { title: "Tailscale funnel est active avec une authentification Gateway trop faible", recommendation: "Configurez une authentification forte avant toute exposition publique." },
    "remote-direct-insecure-ws": { title: "La connexion distante directe du Gateway utilise un ws:// non securise", recommendation: "En dehors de localhost, remplacez gateway.remote.url par wss://." },
    "commands-access-groups-disabled": { title: "Les groupes d'acces aux commandes sont desactives", recommendation: "Activez commands.useAccessGroups=true pour resserrer les frontieres d'acces." },
    "commands-bash-elevated-wildcard": { title: "La commande bash est activee et la liste d'elevation contient un joker", recommendation: "Remplacez le joker allowFrom par une liste explicite d'expediteurs de confiance." },
    "commands-config-writable-channel": { title: "La commande d'ecriture de configuration est exposee a des canaux actifs", recommendation: "Desactivez commands.config ou mettez configWrites=false sur les canaux non fiables." },
    "logging-redact-sensitive-off": { title: "La redaction des donnees sensibles dans les logs est desactivee", recommendation: "Activez la redaction des donnees sensibles pour reduire le risque de fuite d'identifiants." },
    "claw-guard-disabled": { title: "L'entree du plugin Claw Guard est desactivee", recommendation: "Reactivez l'entree du plugin Claw Guard dans la configuration OpenClaw." },
    "claw-guard-feature-disabled": { title: "La protection d'execution Claw Guard est desactivee", recommendation: "Definissez claw-guard config.enabled=true pour activer la protection." },
    "claw-guard-ignore-mode": { title: "Claw Guard fonctionne en mode ignore", recommendation: "En production, utilisez standard ou enforce pour activer les protections locales." },
    "claw-guard-standard-mode": { title: "Claw Guard fonctionne en mode standard", recommendation: "Utilisez enforce en production si les avertissements doivent devenir des blocages fermes." },
    "claw-guard-allow-wildcard": { title: "La liste blanche Claw Guard contient des jokers", recommendation: "Supprimez les jokers et limitez precisement la portee des regles." },
    "claw-guard-install-intercept-disabled": { title: "L'interception des operations d'installation est desactivee", recommendation: "Activez l'interception des installations pour reduire le risque de chaine d'approvisionnement." },
    "plugins-load-path-risky": { title: "Les chemins de chargement des plugins incluent des chemins relatifs ou temporaires", recommendation: "Utilisez des chemins absolus stables hors des emplacements temporaires." },
    "plaintext-model-api-keys-in-config": { title: "Des cles API de modele sont stockees directement dans la configuration", recommendation: "Pour un partage, des sauvegardes et une exploitation plus sure, preferez env/file/exec SecretRef." },
    "plaintext-secrets-in-config": { title: "Des secrets en clair sont stockes dans la configuration", recommendation: "Deplacez les secrets vers des variables d'environnement et gardez la configuration assainie." },
    "config-file-permissions-too-open": { title: "Les permissions du fichier de configuration OpenClaw sont trop larges", recommendation: "Restreignez les permissions au proprietaire seul, par exemple 600." },
  },
  exposure: {
    "public-bind-detected": { title: "Une configuration de bind reseau public a ete detectee" },
    "insecure-http-detected": { title: "Une URL HTTP sans TLS a ete detectee dans la configuration" },
  },
  dynamic: {
    groupPolicyOpen: (channel) => ({ title: `Le canal ${channel} autorise un acces de groupe ouvert`, recommendation: "Pour la production, preferez une politique de groupe allowlist ou restricted." }),
    dmOpenWildcard: (channel) => ({ title: `Le canal ${channel} autorise les DM ouverts avec joker`, recommendation: "Remplacez le joker allowFrom par une liste explicite d'expediteurs autorises." }),
  },
};

const deCatalog: SecurityFindingCatalog = {
  config: {
    "cfg-not-object": { title: "Die OpenClaw-Konfiguration fehlt oder ist ungueltig", details: "Der Scanner konnte das geladene Konfigurationsobjekt nicht analysieren.", recommendation: "Pruefen Sie openclaw.json und fuehren Sie dann /sec_scan erneut aus." },
    "gateway-public-bind": { title: "Gateway bindet an eine oeffentliche Netzwerkschnittstelle", recommendation: 'Verwenden Sie fuer gateway.bind nach Moeglichkeit "loopback".' },
    "gateway-auth-weak-on-non-loopback": { title: "Gateway ist ausserhalb von loopback ohne starke Authentifizierung exponiert", details: "Wenn bind nicht loopback ist, ist ein starkes token oder password erforderlich.", recommendation: "Aktivieren Sie die Authentifizierung und setzen Sie ein ausreichend starkes token oder password." },
    "gateway-auth-disabled": { title: "Gateway-Authentifizierung ist deaktiviert", recommendation: "Verwenden Sie Token- oder Passwort-Authentifizierung mit starken Zugangsdaten." },
    "control-ui-device-auth-disabled": { title: "Die Geraete-Authentifizierung der Control UI ist deaktiviert", recommendation: "Deaktivieren Sie sie nur fuer kurze Notfall-Diagnosen." },
    "control-ui-insecure-auth-enabled": { title: "Die Control UI erlaubt unsichere Authentifizierung", recommendation: "Setzen Sie allowInsecureAuth=false und nutzen Sie HTTPS oder nur lokalen Zugriff." },
    "hooks-token-weak": { title: "Gateway-Hooks sind aktiviert, aber das Token ist zu schwach", recommendation: "Konfigurieren Sie fuer hooks.token einen langen zufaelligen Geheimwert." },
    "tailscale-funnel-weak-auth": { title: "Tailscale funnel ist aktiviert, aber die Gateway-Authentifizierung ist zu schwach", recommendation: "Richten Sie vor der oeffentlichen Exponierung eine starke Authentifizierung ein." },
    "remote-direct-insecure-ws": { title: "Die direkte Remote-Verbindung des Gateway verwendet unsicheres ws://", recommendation: "Ausserhalb von localhost sollte gateway.remote.url auf wss:// gesetzt werden." },
    "commands-access-groups-disabled": { title: "Befehlszugriffsgruppen sind deaktiviert", recommendation: "Setzen Sie commands.useAccessGroups=true, um die Zugriffsgrenzen zu verschaerfen." },
    "commands-bash-elevated-wildcard": { title: "Der bash-Befehl ist aktiv und die Elevation-Allowlist enthaelt einen Platzhalter", recommendation: "Ersetzen Sie den allowFrom-Platzhalter durch eine explizite Liste vertrauenswuerdiger Absender." },
    "commands-config-writable-channel": { title: "Der Konfigurations-Schreibbefehl ist in aktiven Kanaelen exponiert", recommendation: "Deaktivieren Sie commands.config oder setzen Sie fuer unvertraute Kanaele configWrites=false." },
    "logging-redact-sensitive-off": { title: "Die Maskierung sensibler Daten in Logs ist deaktiviert", recommendation: "Aktivieren Sie die Maskierung sensibler Daten, um das Risiko von Credential-Leaks zu senken." },
    "claw-guard-disabled": { title: "Der Claw-Guard-Plugin-Eintrag ist deaktiviert", recommendation: "Aktivieren Sie den Claw-Guard-Plugin-Eintrag in der OpenClaw-Konfiguration." },
    "claw-guard-feature-disabled": { title: "Der Laufzeitschutz von Claw Guard ist deaktiviert", recommendation: "Setzen Sie claw-guard config.enabled=true, um den Schutz zu aktivieren." },
    "claw-guard-ignore-mode": { title: "Claw Guard laeuft im ignore-Modus", recommendation: "Verwenden Sie in Produktion standard oder enforce, um lokale Schutzmechanismen zu aktivieren." },
    "claw-guard-standard-mode": { title: "Claw Guard laeuft im standard-Modus", recommendation: "Verwenden Sie in Produktion enforce, wenn Warnungen zu harten Blockierungen werden sollen." },
    "claw-guard-allow-wildcard": { title: "Die Claw-Guard-Allowlist enthaelt Platzhalter", recommendation: "Entfernen Sie Platzhalter und grenzen Sie die Regeln praezise ein." },
    "claw-guard-install-intercept-disabled": { title: "Die Interception von Installationsoperationen ist deaktiviert", recommendation: "Aktivieren Sie die Installations-Interception, um Lieferkettenrisiken zu senken." },
    "plugins-load-path-risky": { title: "Plugin-Ladepfade enthalten relative oder temporaere Orte", recommendation: "Verwenden Sie stabile absolute Pfade ausserhalb temporaerer Verzeichnisse." },
    "plaintext-model-api-keys-in-config": { title: "Modell-API-Schluessel werden direkt in der Konfiguration gespeichert", recommendation: "Fuer sichereres Teilen, Backup und Betrieb sollten env/file/exec SecretRefs bevorzugt werden." },
    "plaintext-secrets-in-config": { title: "Klartext-Geheimnisse wurden in der Konfiguration erkannt", recommendation: "Verschieben Sie Geheimnisse in Umgebungsvariablen und halten Sie die Konfiguration sauber." },
    "config-file-permissions-too-open": { title: "Die Berechtigungen der OpenClaw-Konfigurationsdatei sind zu offen", recommendation: "Beschraenken Sie die Datei auf Eigentuemer-Zugriff, zum Beispiel 600." },
  },
  exposure: {
    "public-bind-detected": { title: "Oeffentliche Netzwerk-Bind-Konfiguration erkannt" },
    "insecure-http-detected": { title: "Nicht-TLS-HTTP-Endpunkt in der Konfiguration erkannt" },
  },
  dynamic: {
    groupPolicyOpen: (channel) => ({ title: `Kanal ${channel} erlaubt offenen Gruppenzugriff`, recommendation: "Fuer Produktionskanaele wird allowlist oder restricted empfohlen." }),
    dmOpenWildcard: (channel) => ({ title: `Kanal ${channel} erlaubt offene DMs mit Platzhalter`, recommendation: "Ersetzen Sie den allowFrom-Platzhalter durch eine explizite Absender-Allowlist." }),
  },
};

const esCatalog: SecurityFindingCatalog = {
  config: {
    "cfg-not-object": { title: "La configuracion de OpenClaw falta o es invalida", details: "El escaner no pudo analizar el objeto de configuracion cargado.", recommendation: "Revise openclaw.json y vuelva a ejecutar /sec_scan." },
    "gateway-public-bind": { title: "Gateway escucha en una interfaz de red publica", recommendation: 'Use "loopback" para gateway.bind salvo que sea estrictamente necesario.' },
    "gateway-auth-weak-on-non-loopback": { title: "Gateway esta expuesto fuera de loopback sin autenticacion fuerte", details: "Cuando bind no es loopback, se requiere un token o password fuerte.", recommendation: "Active la autenticacion y configure un token o password suficientemente fuerte." },
    "gateway-auth-disabled": { title: "La autenticacion de Gateway esta deshabilitada", recommendation: "Use autenticacion por token o password con credenciales fuertes." },
    "control-ui-device-auth-disabled": { title: "La autenticacion de dispositivos de Control UI esta deshabilitada", recommendation: "No la deshabilite salvo para un diagnostico de emergencia y corta duracion." },
    "control-ui-insecure-auth-enabled": { title: "Control UI permite autenticacion insegura", recommendation: "Establezca allowInsecureAuth=false y use HTTPS o solo acceso local." },
    "hooks-token-weak": { title: "Gateway hooks esta habilitado pero el token es debil", recommendation: "Configure un secreto largo y aleatorio en hooks.token." },
    "tailscale-funnel-weak-auth": { title: "Tailscale funnel esta habilitado con autenticacion Gateway debil", recommendation: "Configure autenticacion fuerte antes de exponer el servicio." },
    "remote-direct-insecure-ws": { title: "La conexion remota directa del Gateway usa ws:// inseguro", recommendation: "Fuera de localhost, cambie gateway.remote.url a wss://." },
    "commands-access-groups-disabled": { title: "Los grupos de acceso a comandos estan deshabilitados", recommendation: "Establezca commands.useAccessGroups=true para reforzar los limites de acceso." },
    "commands-bash-elevated-wildcard": { title: "El comando bash esta habilitado y la allowlist elevada contiene comodin", recommendation: "Reemplace el comodin de allowFrom por una lista explicita de remitentes de confianza." },
    "commands-config-writable-channel": { title: "El comando de escritura de configuracion esta expuesto a canales habilitados", recommendation: "Deshabilite commands.config o establezca configWrites=false en canales no confiables." },
    "logging-redact-sensitive-off": { title: "La redaccion de datos sensibles en logs esta deshabilitada", recommendation: "Active la redaccion de datos sensibles para reducir el riesgo de fuga de credenciales." },
    "claw-guard-disabled": { title: "La entrada del plugin Claw Guard esta deshabilitada", recommendation: "Vuelva a habilitar la entrada del plugin Claw Guard en la configuracion de OpenClaw." },
    "claw-guard-feature-disabled": { title: "La proteccion en tiempo de ejecucion de Claw Guard esta deshabilitada", recommendation: "Establezca claw-guard config.enabled=true para activar la proteccion." },
    "claw-guard-ignore-mode": { title: "Claw Guard se ejecuta en modo ignore", recommendation: "En produccion use standard o enforce para activar las protecciones locales." },
    "claw-guard-standard-mode": { title: "Claw Guard se ejecuta en modo standard", recommendation: "Use enforce en produccion si las advertencias deben convertirse en bloqueos duros." },
    "claw-guard-allow-wildcard": { title: "La allowlist de Claw Guard contiene comodines", recommendation: "Elimine los comodines y limite el alcance de las reglas con precision." },
    "claw-guard-install-intercept-disabled": { title: "La interceptacion de operaciones de instalacion esta deshabilitada", recommendation: "Habilite la interceptacion de instalaciones para reducir el riesgo de cadena de suministro." },
    "plugins-load-path-risky": { title: "Las rutas de carga de plugins incluyen ubicaciones relativas o temporales", recommendation: "Use rutas absolutas estables fuera de directorios temporales." },
    "plaintext-model-api-keys-in-config": { title: "Las claves API de modelo estan guardadas directamente en la configuracion", recommendation: "Para un uso compartido, respaldo y operacion mas seguros, prefiera env/file/exec SecretRef." },
    "plaintext-secrets-in-config": { title: "Se detectaron secretos en texto plano dentro de la configuracion", recommendation: "Mueva los secretos a variables de entorno y mantenga la configuracion saneada." },
    "config-file-permissions-too-open": { title: "Los permisos del archivo de configuracion de OpenClaw son demasiado abiertos", recommendation: "Restrinja el archivo solo al propietario, por ejemplo 600." },
  },
  exposure: {
    "public-bind-detected": { title: "Se detecto una configuracion de bind de red publica" },
    "insecure-http-detected": { title: "Se detecto un endpoint HTTP sin TLS en la configuracion" },
  },
  dynamic: {
    groupPolicyOpen: (channel) => ({ title: `El canal ${channel} permite acceso abierto en grupos`, recommendation: "Para canales de produccion, se recomienda una politica allowlist o restricted." }),
    dmOpenWildcard: (channel) => ({ title: `El canal ${channel} permite DM abiertos con comodin`, recommendation: "Reemplace el comodin de allowFrom por una lista explicita de remitentes permitidos." }),
  },
};

const ruCatalog: SecurityFindingCatalog = {
  config: {
    "cfg-not-object": { title: "Конфигурация OpenClaw отсутствует или повреждена", details: "Сканер не смог разобрать загруженный объект конфигурации.", recommendation: "Проверьте openclaw.json и снова запустите /sec_scan." },
    "gateway-public-bind": { title: "Gateway слушает на публичном сетевом интерфейсе", recommendation: 'Используйте "loopback" для gateway.bind, если внешний доступ не нужен.' },
    "gateway-auth-weak-on-non-loopback": { title: "Gateway опубликован вне loopback без сильной аутентификации", details: "Когда bind не loopback, требуется сильный token или password.", recommendation: "Включите аутентификацию и задайте достаточно сильный token или password." },
    "gateway-auth-disabled": { title: "Аутентификация Gateway отключена", recommendation: "Используйте аутентификацию по token или password с сильными учетными данными." },
    "control-ui-device-auth-disabled": { title: "Аутентификация устройств в Control UI отключена", recommendation: "Не отключайте ее вне короткой аварийной диагностики." },
    "control-ui-insecure-auth-enabled": { title: "Control UI допускает небезопасную аутентификацию", recommendation: "Установите allowInsecureAuth=false и используйте HTTPS или только локальный доступ." },
    "hooks-token-weak": { title: "Gateway hooks включен, но token слишком слабый", recommendation: "Задайте для hooks.token длинное случайное секретное значение." },
    "tailscale-funnel-weak-auth": { title: "Tailscale funnel включен при слабой аутентификации Gateway", recommendation: "Сначала настройте сильную аутентификацию, а затем открывайте внешний доступ." },
    "remote-direct-insecure-ws": { title: "Удаленное прямое подключение Gateway использует небезопасный ws://", recommendation: "За пределами localhost переведите gateway.remote.url на wss://." },
    "commands-access-groups-disabled": { title: "Группы доступа к командам отключены", recommendation: "Установите commands.useAccessGroups=true, чтобы ужесточить границы доступа." },
    "commands-bash-elevated-wildcard": { title: "Команда bash включена, а allowlist для повышения прав содержит подстановку", recommendation: "Замените подстановку allowFrom явным списком доверенных отправителей." },
    "commands-config-writable-channel": { title: "Команда записи конфигурации доступна в включенных каналах", recommendation: "Отключите commands.config или выставьте configWrites=false для недоверенных каналов." },
    "logging-redact-sensitive-off": { title: "Маскирование чувствительных данных в логах отключено", recommendation: "Включите маскирование чувствительных данных, чтобы снизить риск утечки учетных данных." },
    "claw-guard-disabled": { title: "Запись плагина Claw Guard отключена", recommendation: "Снова включите запись плагина Claw Guard в конфигурации OpenClaw." },
    "claw-guard-feature-disabled": { title: "Защита времени выполнения Claw Guard отключена", recommendation: "Установите claw-guard config.enabled=true, чтобы включить защиту." },
    "claw-guard-ignore-mode": { title: "Claw Guard работает в режиме ignore", recommendation: "В продакшене используйте standard или enforce, чтобы активировать локальные защиты." },
    "claw-guard-standard-mode": { title: "Claw Guard работает в режиме standard", recommendation: "Используйте enforce в продакшене, если предупреждения должны становиться жесткими блокировками." },
    "claw-guard-allow-wildcard": { title: "Allowlist Claw Guard содержит подстановки", recommendation: "Удалите подстановки и точно сузьте область правил." },
    "claw-guard-install-intercept-disabled": { title: "Перехват операций установки отключен", recommendation: "Включите перехват установок, чтобы снизить риск атак по цепочке поставок." },
    "plugins-load-path-risky": { title: "Пути загрузки плагинов содержат относительные или временные расположения", recommendation: "Используйте стабильные абсолютные пути вне временных каталогов." },
    "plaintext-model-api-keys-in-config": { title: "Ключи API моделей хранятся прямо в конфигурации", recommendation: "Для более безопасного обмена, резервного копирования и эксплуатации предпочтительнее env/file/exec SecretRef." },
    "plaintext-secrets-in-config": { title: "В конфигурации обнаружены секреты в открытом виде", recommendation: "Перенесите секреты в переменные окружения и держите конфигурацию очищенной." },
    "config-file-permissions-too-open": { title: "Права файла конфигурации OpenClaw слишком широкие", recommendation: "Ограничьте доступ к файлу только владельцем, например режимом 600." },
  },
  exposure: {
    "public-bind-detected": { title: "Обнаружена конфигурация публичного сетевого bind" },
    "insecure-http-detected": { title: "В конфигурации обнаружен HTTP-адрес без TLS" },
  },
  dynamic: {
    groupPolicyOpen: (channel) => ({ title: `Канал ${channel} разрешает открытый групповой доступ`, recommendation: "Для продакшен-каналов лучше использовать allowlist или restricted." }),
    dmOpenWildcard: (channel) => ({ title: `Канал ${channel} разрешает открытые DM по подстановке`, recommendation: "Замените подстановку allowFrom явным списком разрешенных отправителей." }),
  },
};

const securityFindingCatalogs: Record<SupportedLocale, SecurityFindingCatalog> = {
  "en-US": {
    config: {},
    exposure: {},
    dynamic: {
      groupPolicyOpen: (channel) => ({ title: `Channel ${channel} allows open group access`, recommendation: "Prefer allowlist/restricted group policy for production channels." }),
      dmOpenWildcard: (channel) => ({ title: `Channel ${channel} allows open DM from wildcard`, recommendation: "Replace wildcard allowFrom with explicit sender allowlist." }),
    },
  },
  "zh-CN": zhCatalog,
  "ja-JP": jaCatalog,
  "ko-KR": koCatalog,
  "fr-FR": frCatalog,
  "de-DE": deCatalog,
  "es-ES": esCatalog,
  "ru-RU": ruCatalog,
};

function translateConfigFindingForLocale(locale: SupportedLocale, finding: ConfigSecurityFinding): ConfigSecurityFinding {
  const catalog = securityFindingCatalogs[locale];
  const groupChannel = matchChannelFinding(finding.id, "channel-group-policy-open:");
  if (groupChannel) {
    return { ...finding, ...catalog.dynamic.groupPolicyOpen(groupChannel) };
  }
  const dmChannel = matchChannelFinding(finding.id, "channel-dm-open-wildcard:");
  if (dmChannel) {
    return { ...finding, ...catalog.dynamic.dmOpenWildcard(dmChannel) };
  }
  return {
    ...finding,
    ...(catalog.config[finding.id] ?? {}),
  };
}

function translateExposureFindingForLocale(locale: SupportedLocale, finding: ExposureFinding): ExposureFinding {
  const catalog = securityFindingCatalogs[locale];
  return {
    ...finding,
    ...(catalog.exposure[finding.id] ?? {}),
  };
}

// Keep one locale-aware formatter path so new finding ids only need catalog entries, not new formatter functions.
export function createLocalizedSecurityScanFormatter(locale: SupportedLocale, labels: SecurityScanLabels) {
  return (message: SecurityScanCommandResult): string =>
    formatSecurityScanText(labels, message, {
      translateConfigFinding: (finding) => translateConfigFindingForLocale(locale, finding),
      translateExposureFinding: (finding) => translateExposureFindingForLocale(locale, finding),
    });
}
