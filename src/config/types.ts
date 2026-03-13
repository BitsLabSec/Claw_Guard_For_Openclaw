export type ClawGuardMode = "enforce" | "audit";

export type ClawGuardRuleList = {
  commands: string[];
  paths: string[];
  urls: string[];
};

export type ClawGuardConfig = {
  enabled: boolean;
  mode: ClawGuardMode;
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
  rules: {
    allow: ClawGuardRuleList;
    deny: ClawGuardRuleList;
  };
};
