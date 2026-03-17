export type BlockStatsCommandResult = {
  total?: number;
  blocked?: number;
  warned?: number;
  observed?: number;
  uploaded?: number;
  byKind?: Record<string, number>;
};

type BlockStatsLabels = {
  title: string;
  total: string;
  blocked: string;
  warned: string;
  observed: string;
  uploaded: string;
  byKind: string;
  noKinds: string;
};

// Present audit counters as plain text so chat users do not need to read raw JSON.
export function createBlockStatsFormatter(labels: BlockStatsLabels) {
  return (message: BlockStatsCommandResult): string => {
    const byKind = Object.entries(message.byKind ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const lines = [
      labels.title,
      "",
      `${labels.total}: ${message.total ?? 0}`,
      `${labels.blocked}: ${message.blocked ?? 0}`,
      `${labels.warned}: ${message.warned ?? 0}`,
      `${labels.observed}: ${message.observed ?? 0}`,
      `${labels.uploaded}: ${message.uploaded ?? 0}`,
      "",
      labels.byKind,
    ];

    if (byKind.length === 0) {
      lines.push(labels.noKinds);
    } else {
      lines.push(...byKind.map(([kind, count]) => `- ${kind}: ${count}`));
    }

    return lines.join("\n");
  };
}
