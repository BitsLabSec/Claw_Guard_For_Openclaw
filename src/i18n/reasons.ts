import type { SupportedLocale } from "./types.js";

// Keep detector/policy reason codes stable and translate only at the user-facing edge.
type ReasonMessages = {
  unspecified: string;
  blockedPrefix: string;
  pausedBlock: string;
  remoteFailureBlock: string;
  reasons: Record<string, string>;
};

const reasonMessages: Record<SupportedLocale, ReasonMessages> = {
  "en-US": {
    unspecified: "unspecified",
    blockedPrefix: "claw-guard blocked",
    pausedBlock: "claw-guard paused: tool calls are blocked",
    remoteFailureBlock: "claw-guard blocked because guard server evaluation failed",
    reasons: {
      paused: "guard is paused",
      remote_evaluate_failed: "guard server evaluation failed",
      disabled: "guard is disabled",
      default: "no specific policy matched",
      "allowlist:command": "command matched the allowlist",
      "allowlist:path": "path matched the allowlist",
      "allowlist:url": "URL matched the allowlist",
      "denylist:command": "command matched the denylist",
      "denylist:path": "path matched the denylist",
      "denylist:url": "URL matched the denylist",
      "dangerous:destructive_command": "destructive command detected",
      "dangerous:remote_script": "remote script execution detected",
      "dangerous:code_injection": "code injection pattern detected",
      "dangerous:credential_access": "credential access detected",
      "dangerous:credential_exfiltration": "sensitive data exfiltration detected",
      "dangerous:reverse_shell": "reverse shell pattern detected",
      "dangerous:auth_tamper": "authentication or trust configuration tampering detected",
      "dangerous:persistence_mutation": "persistence or privilege mutation detected",
      "dangerous:core_permission_tamper": "core file permission tampering detected",
      "dangerous:privilege_escalation": "privilege escalation detected",
      "dangerous:localhost_access": "localhost access detected",
      "dangerous:cloud_metadata_access": "cloud metadata access detected",
      "dangerous:critical_sensitive_path": "critical sensitive path access detected",
      "dangerous:sensitive_path": "sensitive path access detected",
      "dangerous:sudo_operation": "sudo operation detected",
      "dangerous:package_install": "environment-changing package install detected",
      "dangerous:docker_run": "docker run detected",
      "dangerous:firewall_mutation": "firewall rule mutation detected",
      "dangerous:service_control": "service control operation detected",
      "dangerous:process_kill": "process termination detected",
      "dangerous:gateway_mutation": "gateway mutation detected",
      "dangerous:cron_mutation": "cron mutation detected",
      "dangerous:node_sensitive_capability": "sensitive node capability detected",
      "dangerous:node_command_execution": "node command execution detected",
      "dangerous:outbound_message_action": "outbound message action detected",
      "dangerous:cross_session_send": "cross-session send detected",
      "dangerous:session_spawn": "session spawn detected",
      "dangerous:subagent_spawn": "sub-agent spawn detected",
      "policy:plugin_install": "remote policy flagged plugin install risk",
      "policy:skill_install": "remote policy flagged skill install risk",
      "blocked:skill_hash_match": "skill hash matched a blocked artifact",
      "flagged:skill_hash_match": "skill hash matched a flagged artifact",
      "blocked:destructive_delete": "remote policy blocked destructive delete behavior",
      "flagged:plugin_install": "remote policy flagged plugin install behavior",
    },
  },
  "zh-CN": {
    unspecified: "未说明",
    blockedPrefix: "Claw Guard 已拦截",
    pausedBlock: "Claw Guard 已暂停：工具调用已被拦截",
    remoteFailureBlock: "Claw Guard 已拦截：Guard Server 风险评估失败",
    reasons: {
      paused: "当前处于暂停保护状态",
      remote_evaluate_failed: "Guard Server 风险评估失败",
      disabled: "防护已关闭",
      default: "未命中特定策略",
      "allowlist:command": "命中了命令白名单",
      "allowlist:path": "命中了路径白名单",
      "allowlist:url": "命中了 URL 白名单",
      "denylist:command": "命中了命令黑名单",
      "denylist:path": "命中了路径黑名单",
      "denylist:url": "命中了 URL 黑名单",
      "dangerous:destructive_command": "检测到破坏性命令",
      "dangerous:remote_script": "检测到远程脚本执行",
      "dangerous:code_injection": "检测到代码注入模式",
      "dangerous:credential_access": "检测到凭据访问行为",
      "dangerous:credential_exfiltration": "检测到敏感数据外发行为",
      "dangerous:reverse_shell": "检测到反弹 shell 模式",
      "dangerous:auth_tamper": "检测到认证或信任配置篡改",
      "dangerous:persistence_mutation": "检测到持久化或权限账户变更",
      "dangerous:core_permission_tamper": "检测到核心文件权限篡改",
      "dangerous:privilege_escalation": "检测到提权行为",
      "dangerous:localhost_access": "检测到本地回环地址访问",
      "dangerous:cloud_metadata_access": "检测到云元数据访问",
      "dangerous:critical_sensitive_path": "检测到高危敏感路径访问",
      "dangerous:sensitive_path": "检测到敏感路径访问",
      "dangerous:sudo_operation": "检测到 sudo 操作",
      "dangerous:package_install": "检测到会修改环境的软件安装操作",
      "dangerous:docker_run": "检测到 docker run 操作",
      "dangerous:firewall_mutation": "检测到防火墙规则变更",
      "dangerous:service_control": "检测到服务启停操作",
      "dangerous:process_kill": "检测到进程终止操作",
      "dangerous:gateway_mutation": "检测到 Gateway 配置或状态变更",
      "dangerous:cron_mutation": "检测到定时任务变更",
      "dangerous:node_sensitive_capability": "检测到敏感节点能力调用",
      "dangerous:node_command_execution": "检测到节点命令执行能力",
      "dangerous:outbound_message_action": "检测到外发消息操作",
      "dangerous:cross_session_send": "检测到跨会话发送行为",
      "dangerous:session_spawn": "检测到会话创建行为",
      "dangerous:subagent_spawn": "检测到子代理创建行为",
      "policy:plugin_install": "远端策略判定插件安装存在风险",
      "policy:skill_install": "远端策略判定技能安装存在风险",
      "blocked:skill_hash_match": "技能哈希命中已封禁样本",
      "flagged:skill_hash_match": "技能哈希命中风险样本",
      "blocked:destructive_delete": "远端策略拦截了破坏性删除行为",
      "flagged:plugin_install": "远端策略标记了插件安装风险",
    },
  },
  "ja-JP": {
    unspecified: "未指定",
    blockedPrefix: "Claw Guard によりブロック",
    pausedBlock: "Claw Guard は一時停止中です: ツール呼び出しはブロックされます",
    remoteFailureBlock: "Claw Guard によりブロックされました: Guard Server の評価に失敗しました",
    reasons: {},
  },
  "ko-KR": {
    unspecified: "지정되지 않음",
    blockedPrefix: "Claw Guard 차단",
    pausedBlock: "Claw Guard 일시 중지 상태: 도구 호출이 차단되었습니다",
    remoteFailureBlock: "Claw Guard 차단: Guard Server 평가에 실패했습니다",
    reasons: {},
  },
  "fr-FR": {
    unspecified: "non precise",
    blockedPrefix: "Claw Guard a bloque",
    pausedBlock: "Claw Guard en pause : les appels d'outil sont bloques",
    remoteFailureBlock: "Claw Guard a bloque l'action car l'evaluation du serveur a echoue",
    reasons: {},
  },
  "de-DE": {
    unspecified: "nicht angegeben",
    blockedPrefix: "Claw Guard hat blockiert",
    pausedBlock: "Claw Guard ist pausiert: Tool-Aufrufe sind blockiert",
    remoteFailureBlock: "Claw Guard hat blockiert, weil die Serverauswertung fehlgeschlagen ist",
    reasons: {},
  },
  "es-ES": {
    unspecified: "sin especificar",
    blockedPrefix: "Claw Guard bloqueo la accion",
    pausedBlock: "Claw Guard esta en pausa: las llamadas de herramientas estan bloqueadas",
    remoteFailureBlock: "Claw Guard bloqueo la accion porque fallo la evaluacion del servidor",
    reasons: {},
  },
  "ru-RU": {
    unspecified: "не указано",
    blockedPrefix: "Claw Guard заблокировал действие",
    pausedBlock: "Claw Guard на паузе: вызовы инструментов заблокированы",
    remoteFailureBlock: "Claw Guard заблокировал действие из-за сбоя проверки сервера",
    reasons: {},
  },
};

function getReasonMessages(locale: SupportedLocale): ReasonMessages {
  return reasonMessages[locale];
}

export function localizeGuardReason(locale: SupportedLocale, reason: string): string {
  // Fall back to the English phrase first so unknown locale-specific entries do not leak raw codes unnecessarily.
  const exact = getReasonMessages(locale).reasons[reason];
  if (exact) {
    return exact;
  }
  return reasonMessages["en-US"].reasons[reason] ?? reason;
}

export function formatLocalizedGuardReasons(locale: SupportedLocale, reasons: string[]): string[] {
  if (reasons.length === 0) {
    return [getReasonMessages(locale).unspecified];
  }
  return reasons.filter(Boolean).map((reason) => localizeGuardReason(locale, reason));
}

export function formatLocalizedBlockReason(locale: SupportedLocale, reasons: string[]): string {
  const message = getReasonMessages(locale);
  const localizedReasons = formatLocalizedGuardReasons(locale, reasons);
  return `${message.blockedPrefix} (${localizedReasons.join(", ")})`;
}

export function formatPausedBlockReason(locale: SupportedLocale): string {
  return getReasonMessages(locale).pausedBlock;
}

export function formatRemoteFailureBlockReason(locale: SupportedLocale): string {
  return getReasonMessages(locale).remoteFailureBlock;
}
