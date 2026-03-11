export type ExposureFinding = {
  id: string;
  severity: "low" | "medium" | "high";
  title: string;
  details?: string;
};

export type ExposureScanner = {
  scan: () => Promise<ExposureFinding[]>;
};

