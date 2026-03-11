export type BackupPlan = {
  enabled: boolean;
  targetDir: string;
};

export type BackupService = {
  run: () => Promise<void>;
};

