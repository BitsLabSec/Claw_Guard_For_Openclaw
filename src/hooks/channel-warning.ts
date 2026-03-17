import { readFile } from "node:fs/promises";
import type { ClawGuardConfig } from "../config/types.js";
import { formatGuardNotice, resolveNoticeLocale } from "../i18n/index.js";
import type { GuardNoticeSeverity } from "../i18n/types.js";
import type { OpenClawPluginApi } from "../openclaw.js";

type DeliveryContext = {
  channel?: string;
  to?: string;
  accountId?: string;
  threadId?: string | number;
};

type SessionEntryLike = {
  channel?: string;
  lastChannel?: string;
  lastTo?: string;
  lastAccountId?: string;
  lastThreadId?: string | number;
  deliveryContext?: DeliveryContext;
};

type SendWarningParams = {
  api: OpenClawPluginApi;
  cfg: ClawGuardConfig;
  preferredLocale?: string;
  sessionKey?: string;
  severity: GuardNoticeSeverity;
  action: "warn" | "block";
  toolName: string;
  instruction: string;
  reasons: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeSessionKey(sessionKey: string): string {
  return sessionKey.trim().toLowerCase();
}

function parseSessionThreadInfo(sessionKey: string | undefined): {
  baseSessionKey: string | undefined;
  threadId: string | number | undefined;
} {
  if (!sessionKey) {
    return { baseSessionKey: undefined, threadId: undefined };
  }
  const topicIndex = sessionKey.lastIndexOf(":topic:");
  const threadIndex = sessionKey.lastIndexOf(":thread:");
  const markerIndex = Math.max(topicIndex, threadIndex);
  const marker = topicIndex > threadIndex ? ":topic:" : ":thread:";
  const baseSessionKey = markerIndex === -1 ? sessionKey : sessionKey.slice(0, markerIndex);
  const rawThreadId =
    markerIndex === -1 ? undefined : sessionKey.slice(markerIndex + marker.length).trim();
  if (!rawThreadId) {
    return { baseSessionKey, threadId: undefined };
  }
  const numericThreadId = Number.parseInt(rawThreadId, 10);
  return {
    baseSessionKey,
    threadId: Number.isFinite(numericThreadId) ? numericThreadId : rawThreadId,
  };
}

function resolveDeliveryContext(entry: SessionEntryLike | undefined): DeliveryContext | undefined {
  if (!entry) {
    return undefined;
  }
  const channel = entry.deliveryContext?.channel ?? entry.lastChannel ?? entry.channel;
  const to = entry.deliveryContext?.to ?? entry.lastTo;
  const accountId = entry.deliveryContext?.accountId ?? entry.lastAccountId;
  const threadId = entry.deliveryContext?.threadId ?? entry.lastThreadId;
  if (!channel || !to) {
    return undefined;
  }
  return {
    channel: channel.trim().toLowerCase(),
    to: to.trim(),
    accountId: typeof accountId === "string" && accountId.trim() ? accountId.trim() : undefined,
    threadId:
      typeof threadId === "number" && Number.isFinite(threadId)
        ? Math.trunc(threadId)
        : typeof threadId === "string" && threadId.trim()
          ? threadId.trim()
          : undefined,
  };
}

function findSessionEntry(
  store: Record<string, SessionEntryLike>,
  sessionKey: string,
): SessionEntryLike | undefined {
  const exact = store[sessionKey];
  if (exact) {
    return exact;
  }
  const loweredKey = normalizeSessionKey(sessionKey);
  if (store[loweredKey]) {
    return store[loweredKey];
  }
  for (const [candidateKey, candidate] of Object.entries(store)) {
    if (candidateKey.toLowerCase() === loweredKey) {
      return candidate;
    }
  }
  return undefined;
}

async function resolveSessionDeliveryContext(
  api: OpenClawPluginApi,
  sessionKey: string,
): Promise<DeliveryContext | null> {
  const runtimeConfig = await api.runtime?.config?.loadConfig?.();
  const runtimeSession = api.runtime?.channel?.session;
  if (!runtimeSession?.resolveStorePath || !isRecord(runtimeConfig)) {
    return null;
  }
  const sessionConfig = isRecord(runtimeConfig.session) ? runtimeConfig.session : {};
  const storeValue =
    typeof sessionConfig.store === "string" && sessionConfig.store.trim()
      ? sessionConfig.store.trim()
      : undefined;
  const storePath = runtimeSession.resolveStorePath(storeValue);
  if (!storePath) {
    return null;
  }

  const raw = await readFile(storePath, "utf8");
  const parsed = JSON.parse(raw);
  if (!isRecord(parsed)) {
    return null;
  }
  const { baseSessionKey, threadId } = parseSessionThreadInfo(sessionKey);
  const entry =
    findSessionEntry(parsed as Record<string, SessionEntryLike>, sessionKey) ??
    (baseSessionKey
      ? findSessionEntry(parsed as Record<string, SessionEntryLike>, baseSessionKey)
      : undefined);
  const delivery = resolveDeliveryContext(entry);
  if (!delivery) {
    return null;
  }
  if (delivery.threadId == null && threadId != null) {
    delivery.threadId = threadId;
  }
  return delivery;
}

async function dispatchWarningByChannel(params: {
  api: OpenClawPluginApi;
  openclawConfig: unknown;
  delivery: DeliveryContext;
  text: string;
}): Promise<boolean> {
  const { api, openclawConfig, delivery, text } = params;
  const channel = delivery.channel;
  const to = delivery.to;
  if (!channel || !to) {
    return false;
  }

  if (channel === "telegram" && api.runtime?.channel?.telegram?.sendMessageTelegram) {
    const threadId =
      typeof delivery.threadId === "number"
        ? delivery.threadId
        : typeof delivery.threadId === "string"
          ? Number.parseInt(delivery.threadId, 10)
          : undefined;
    await api.runtime.channel.telegram.sendMessageTelegram(to, text, {
      cfg: openclawConfig,
      accountId: delivery.accountId,
      messageThreadId: Number.isFinite(threadId) ? threadId : undefined,
    });
    return true;
  }

  if (channel === "slack" && api.runtime?.channel?.slack?.sendMessageSlack) {
    await api.runtime.channel.slack.sendMessageSlack(to, text, {
      cfg: openclawConfig,
      accountId: delivery.accountId,
      threadTs:
        typeof delivery.threadId === "string" && delivery.threadId.trim()
          ? delivery.threadId.trim()
          : undefined,
    });
    return true;
  }

  if (channel === "discord" && api.runtime?.channel?.discord?.sendMessageDiscord) {
    await api.runtime.channel.discord.sendMessageDiscord(to, text, {
      cfg: openclawConfig,
      accountId: delivery.accountId,
    });
    return true;
  }

  if (channel === "signal" && api.runtime?.channel?.signal?.sendMessageSignal) {
    await api.runtime.channel.signal.sendMessageSignal(to, text, {
      cfg: openclawConfig,
      accountId: delivery.accountId,
    });
    return true;
  }

  if (channel === "imessage" && api.runtime?.channel?.imessage?.sendMessageIMessage) {
    await api.runtime.channel.imessage.sendMessageIMessage(to, text, {
      config: openclawConfig,
      accountId: delivery.accountId,
    });
    return true;
  }

  if (channel === "whatsapp" && api.runtime?.channel?.whatsapp?.sendMessageWhatsApp) {
    await api.runtime.channel.whatsapp.sendMessageWhatsApp(to, text, {
      verbose: false,
      cfg: openclawConfig,
      accountId: delivery.accountId,
    });
    return true;
  }

  if (channel === "line" && api.runtime?.channel?.line?.sendMessageLine) {
    await api.runtime.channel.line.sendMessageLine(to, text, {
      cfg: openclawConfig,
      accountId: delivery.accountId,
    });
    return true;
  }

  return false;
}

function trimInstruction(instruction: string): string {
  const trimmed = instruction.trim();
  if (trimmed.length <= 180) {
    return trimmed;
  }
  return `${trimmed.slice(0, 177)}...`;
}

export async function sendChannelWarning(params: SendWarningParams): Promise<boolean> {
  if (!params.cfg.notifications.channelWarningsEnabled || !params.sessionKey) {
    return false;
  }
  if (!params.api.runtime?.channel || !params.api.runtime?.config?.loadConfig) {
    return false;
  }

  try {
    const openclawConfig = await params.api.runtime.config.loadConfig();
    const delivery = await resolveSessionDeliveryContext(params.api, params.sessionKey);
    if (!delivery?.channel || !delivery.to) {
      return false;
    }
    const locale = resolveNoticeLocale({
      preferredLocale: params.preferredLocale ?? params.cfg.notifications.defaultLocale,
      recipient: delivery.to,
      envLocale: process.env.LANG,
    });
    const text = formatGuardNotice(locale, {
      severity: params.severity,
      action: params.action,
      toolName: params.toolName,
      instruction: trimInstruction(params.instruction),
      reasons: params.reasons,
    });
    return await dispatchWarningByChannel({
      api: params.api,
      openclawConfig,
      delivery,
      text,
    });
  } catch (error) {
    params.api.logger.warn(`claw-guard channel warning failed: ${String(error)}`);
    return false;
  }
}
