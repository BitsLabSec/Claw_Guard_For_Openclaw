export type ClawGuardMode = "enforce" | "standard" | "ignore";
export type PauseKillScope = "managed" | "descendants";

export type ClawGuardRuleList = {
  commands: string[];
  paths: string[];
  urls: string[];
};

export type ClawGuardConfig = {
  enabled: boolean;
  mode: ClawGuardMode;
  notifications: {
    channelWarningsEnabled: boolean;
    defaultLocale?: string;
  };
  autoUpgrade: {
    enabled: boolean;
    dailyTime?: string;
  };
  pause: {
    active: boolean;
    killChildren: boolean;
    killScope: PauseKillScope;
    killGraceMs: number;
  };
  intercept: {
    installOperations: boolean;
  };
  log: {
    path?: string;
  };
  openclaw: {
    configPath?: string;
    logPath?: string;
  };
  model: {
    provider?: string;
  };
  intel: {
    uploadEnabled: boolean;
    endpoint?: string;
    apiKey?: string;
    timeoutMs: number;
    failClosed: boolean;
  };
  skillReport: {
    enabled: boolean;
  };
  rules: {
    allow: ClawGuardRuleList;
    deny: ClawGuardRuleList;
  };
};
