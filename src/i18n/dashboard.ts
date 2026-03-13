import type { SupportedLocale } from "./types.js";

export type DashboardMessages = {
  lang: string;
  locale: SupportedLocale;
  title: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  loading: string;
  loadError: string;
  runtime: string;
  config: string;
  auditSummary: string;
  recentHooks: string;
  recentAuditLines: string;
  diagnostics: string;
  showDiagnostics: string;
  hideDiagnostics: string;
  language: string;
  actions: string;
  latestAction: string;
  latestScans: string;
  summary: string;
  details: string;
  status: string;
  count: string;
  actionKind: string;
  timestamp: string;
  waiting: string;
  active: string;
  paused: string;
  enabled: string;
  disabled: string;
  generated: string;
  modelAdapter: string;
  ready: string;
  unavailable: string;
  modelProvider: string;
  none: string;
  logPath: string;
  snapshotPath: string;
  snapshotValid: string;
  yes: string;
  no: string;
  lastAction: string;
  lastSignal: string;
  mode: string;
  installInterception: string;
  intelUpload: string;
  failClosed: string;
  plugin: string;
  blocked: string;
  warned: string;
  observed: string;
  uploaded: string;
  totalLines: string;
  refresh: string;
  pauseAction: string;
  resumeAction: string;
  configScanAction: string;
  exposureScanAction: string;
  running: string;
  idle: string;
  requestFailed: string;
  noActionYet: string;
  noScanYet: string;
  configScan: string;
  exposureScan: string;
  ok: string;
  failed: string;
};

const enUS: DashboardMessages = {
  lang: "en",
  locale: "en-US",
  title: "Claw Guard",
  heroEyebrow: "Claw Guard dashboard prototype",
  heroTitle: "Security state inside the same OpenClaw gateway.",
  heroSubtitle:
    "This page is served by the plugin itself through api.registerHttpRoute(). It is not injected into the built-in dashboard shell.",
  loading: "Loading status from",
  loadError: "Failed to load Claw Guard status:",
  runtime: "Runtime",
  config: "Config",
  auditSummary: "Audit summary",
  recentHooks: "Recent hooks",
  recentAuditLines: "Recent audit lines",
  diagnostics: "Diagnostics",
  showDiagnostics: "Show diagnostics",
  hideDiagnostics: "Hide diagnostics",
  language: "Language",
  actions: "Actions",
  latestAction: "Latest action result",
  latestScans: "Latest scans",
  summary: "Summary",
  details: "Details",
  status: "Status",
  count: "Count",
  actionKind: "Action",
  timestamp: "Timestamp",
  waiting: "Waiting for data",
  active: "Active",
  paused: "Paused",
  enabled: "Enabled",
  disabled: "Disabled",
  generated: "Generated",
  modelAdapter: "Model adapter",
  ready: "ready",
  unavailable: "unavailable",
  modelProvider: "Model provider",
  none: "none",
  logPath: "Log path",
  snapshotPath: "Snapshot path",
  snapshotValid: "Snapshot valid",
  yes: "Yes",
  no: "No",
  lastAction: "Last action",
  lastSignal: "Last signal",
  mode: "Mode",
  installInterception: "Install interception",
  intelUpload: "Intel upload",
  failClosed: "Fail closed",
  plugin: "Plugin",
  blocked: "Blocked",
  warned: "Warned",
  observed: "Observed",
  uploaded: "Uploaded",
  totalLines: "Total lines",
  refresh: "Refresh",
  pauseAction: "Pause",
  resumeAction: "Resume",
  configScanAction: "Config scan",
  exposureScanAction: "Exposure scan",
  running: "Running...",
  idle: "Idle",
  requestFailed: "Request failed:",
  noActionYet: "No action has been triggered from this page yet.",
  noScanYet: "No scan result captured yet.",
  configScan: "Config scan",
  exposureScan: "Exposure scan",
  ok: "OK",
  failed: "Failed",
};

const zhCN: DashboardMessages = {
  lang: "zh-CN",
  locale: "zh-CN",
  title: "Claw Guard",
  heroEyebrow: "Claw Guard 页面原型",
  heroTitle: "在同一个 OpenClaw gateway 中查看安全状态。",
  heroSubtitle:
    "这个页面由插件通过 api.registerHttpRoute() 自行提供，并不是注入到内建 dashboard 壳层中。",
  loading: "正在从以下接口加载状态",
  loadError: "加载 Claw Guard 状态失败：",
  runtime: "运行时",
  config: "配置",
  auditSummary: "审计摘要",
  recentHooks: "最近 Hook 记录",
  recentAuditLines: "最近审计日志",
  diagnostics: "诊断信息",
  showDiagnostics: "显示诊断信息",
  hideDiagnostics: "隐藏诊断信息",
  language: "界面语言",
  actions: "操作",
  latestAction: "最近操作结果",
  latestScans: "最近扫描结果",
  summary: "摘要",
  details: "详情",
  status: "状态",
  count: "数量",
  actionKind: "动作",
  timestamp: "时间",
  waiting: "等待数据",
  active: "运行中",
  paused: "已暂停",
  enabled: "已启用",
  disabled: "已禁用",
  generated: "生成时间",
  modelAdapter: "模型适配器",
  ready: "可用",
  unavailable: "不可用",
  modelProvider: "模型提供方",
  none: "无",
  logPath: "日志路径",
  snapshotPath: "快照路径",
  snapshotValid: "快照有效",
  yes: "是",
  no: "否",
  lastAction: "最近动作",
  lastSignal: "最近信号",
  mode: "模式",
  installInterception: "安装拦截",
  intelUpload: "情报上传",
  failClosed: "失败即阻断",
  plugin: "插件",
  blocked: "阻断",
  warned: "告警",
  observed: "观察",
  uploaded: "上传",
  totalLines: "总日志数",
  refresh: "刷新",
  pauseAction: "暂停",
  resumeAction: "恢复",
  configScanAction: "配置扫描",
  exposureScanAction: "暴露扫描",
  running: "执行中...",
  idle: "空闲",
  requestFailed: "请求失败：",
  noActionYet: "这个页面还没有触发过操作。",
  noScanYet: "还没有记录扫描结果。",
  configScan: "配置扫描",
  exposureScan: "暴露扫描",
  ok: "成功",
  failed: "失败",
};

const catalogs: Record<SupportedLocale, DashboardMessages> = {
  "en-US": enUS,
  "zh-CN": zhCN,
  "ja-JP": enUS,
  "ko-KR": enUS,
  "fr-FR": enUS,
  "de-DE": enUS,
  "es-ES": enUS,
  "ru-RU": enUS,
};

export function getDashboardMessages(locale: SupportedLocale): DashboardMessages {
  return catalogs[locale] ?? enUS;
}
