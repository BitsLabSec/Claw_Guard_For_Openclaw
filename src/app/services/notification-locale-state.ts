import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

type LocaleStateFile = {
  defaultLocale: string | null;
  updatedAt: string;
};

export type NotificationLocaleState = {
  getPreferredLocale: () => Promise<string | undefined>;
  setPreferredLocale: (locale: string | undefined) => Promise<{ locale: string | null }>;
};

type CreateNotificationLocaleStateDeps = {
  initialLocale: string | undefined;
  resolveStatePath: () => Promise<string>;
  onChange?: (locale: string | undefined) => void;
  logger?: {
    warn?: (message: string) => void;
  };
};

function isLocaleStateFile(value: unknown): value is LocaleStateFile {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return (
    ("defaultLocale" in candidate && (typeof candidate.defaultLocale === "string" || candidate.defaultLocale === null)) &&
    typeof candidate.updatedAt === "string"
  );
}

// Persist the mutable locale override outside openclaw.json so language changes do not trigger gateway reloads.
export function createNotificationLocaleState(
  deps: CreateNotificationLocaleStateDeps,
): NotificationLocaleState {
  let cachedLocale = deps.initialLocale;
  let loadPromise: Promise<void> | null = null;

  const syncLocale = (locale: string | undefined): void => {
    cachedLocale = locale;
    deps.onChange?.(locale);
  };

  const load = async (): Promise<void> => {
    try {
      const statePath = await deps.resolveStatePath();
      const raw = await readFile(statePath, "utf8");
      const parsed = JSON.parse(raw) as unknown;
      if (!isLocaleStateFile(parsed)) {
        deps.logger?.warn?.("claw-guard locale state invalid; falling back to config locale");
        return;
      }
      syncLocale(parsed.defaultLocale ?? undefined);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code !== "ENOENT") {
        deps.logger?.warn?.(`claw-guard locale state load failed: ${String(error)}`);
      }
    }
  };

  const ensureLoaded = async (): Promise<void> => {
    if (!loadPromise) {
      loadPromise = load();
    }
    await loadPromise;
  };

  return {
    async getPreferredLocale() {
      await ensureLoaded();
      return cachedLocale;
    },
    async setPreferredLocale(locale) {
      await ensureLoaded();
      syncLocale(locale);
      const statePath = await deps.resolveStatePath();
      await mkdir(path.dirname(statePath), { recursive: true });
      await writeFile(
        statePath,
        `${JSON.stringify(
          {
            defaultLocale: locale ?? null,
            updatedAt: new Date().toISOString(),
          } satisfies LocaleStateFile,
          null,
          2,
        )}\n`,
        "utf8",
      );
      return { locale: locale ?? null };
    },
  };
}
