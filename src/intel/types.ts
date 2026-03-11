export type IntelHit = {
  kind: "hash" | "url" | "command" | "path";
  value: string;
  labels: string[];
};

export type IntelClient = {
  lookup: (query: { kind: IntelHit["kind"]; value: string }) => Promise<IntelHit[]>;
  submit: (payload: unknown) => Promise<void>;
};

