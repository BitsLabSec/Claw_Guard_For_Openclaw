import type { ConfigSecurityFinding, ConfigSecuritySeverity, ConfigSecuritySummary } from "../config-security/types.js";
import type { ExposureFinding } from "../exposure/types.js";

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

function translateZhConfigFinding(finding: ConfigSecurityFinding): ConfigSecurityFinding {
  const groupChannel = matchChannelFinding(finding.id, "channel-group-policy-open:");
  if (groupChannel) {
    return {
      ...finding,
      title: `渠道 ${groupChannel} 允许开放群组访问`,
      recommendation: "生产环境建议改为 allowlist 或 restricted 群组策略。",
    };
  }

  const dmChannel = matchChannelFinding(finding.id, "channel-dm-open-wildcard:");
  if (dmChannel) {
    return {
      ...finding,
      title: `渠道 ${dmChannel} 允许任意来源发起私聊`,
      recommendation: "请移除通配符 allowFrom，改为明确的发送者白名单。",
    };
  }

  const translated: Record<string, Partial<ConfigSecurityFinding>> = {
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
    "claw-guard-standard-mode": {
      title: "Claw Guard 当前处于 standard 模式",
      recommendation: "如果生产环境希望把告警升级为硬拦截，建议切换到 enforce 模式。",
    },
    "claw-guard-audit-mode": {
      title: "Claw Guard 当前处于 audit 模式",
      recommendation: "生产环境建议切换到 enforce 模式以阻断高风险操作。",
    },
    "claw-guard-install-intercept-disabled": {
      title: "安装操作拦截已关闭",
      recommendation: "请开启安装操作拦截，降低供应链风险。",
    },
    "claw-guard-allow-wildcard": {
      title: "Claw Guard 白名单中存在通配符",
      recommendation: "请移除通配符白名单，并将规则收紧到明确范围。",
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
  };

  return {
    ...finding,
    ...translated[finding.id],
  };
}

function translateZhExposureFinding(finding: ExposureFinding): ExposureFinding {
  const translated: Record<string, Partial<ExposureFinding>> = {
    "public-bind-detected": {
      title: "检测到配置中存在公网监听",
    },
    "insecure-http-detected": {
      title: "检测到配置中存在非 TLS 的 HTTP 地址",
    },
  };

  return {
    ...finding,
    ...translated[finding.id],
  };
}

export function createDefaultSecurityScanFormatter(labels: SecurityScanLabels) {
  return (message: SecurityScanCommandResult): string => formatSecurityScanText(labels, message);
}

export function createZhSecurityScanFormatter(labels: SecurityScanLabels) {
  return (message: SecurityScanCommandResult): string =>
    formatSecurityScanText(labels, message, {
      translateConfigFinding: translateZhConfigFinding,
      translateExposureFinding: translateZhExposureFinding,
    });
}
