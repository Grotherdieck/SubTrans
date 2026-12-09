import { DEFAULT_SETTINGS } from './constants';
import type {
  HistoryItem,
  ProviderId,
  SubTransSettings,
  UsageStats,
} from './types';
import type { CacheEntry } from './cache';

const KEYS = {
  SETTINGS: 'subtrans_settings_v1',
  USAGE: 'subtrans_usage_v1',
  HISTORY: 'subtrans_history_v1',
  CACHE: 'subtrans_cache_v1',
} as const;

const MAX_HISTORY = 100;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyUsage(): UsageStats {
  const date = todayKey();
  return {
    chatgpt: { date, requests: 0, characters: 0 },
    claude: { date, requests: 0, characters: 0 },
    gemini: { date, requests: 0, characters: 0 },
    custom: { date, requests: 0, characters: 0 },
  };
}

export async function getSettings(): Promise<SubTransSettings> {
  const res = await chrome.storage.local.get(KEYS.SETTINGS);
  const stored = res[KEYS.SETTINGS] as Partial<SubTransSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    customEndpoint: {
      ...DEFAULT_SETTINGS.customEndpoint,
      ...(stored?.customEndpoint ?? {}),
    },
  };
}

export async function saveSettings(patch: Partial<SubTransSettings>): Promise<SubTransSettings> {
  const current = await getSettings();
  const next: SubTransSettings = {
    ...current,
    ...patch,
    customEndpoint: {
      ...current.customEndpoint,
      ...(patch.customEndpoint ?? {}),
    },
  };
  await chrome.storage.local.set({ [KEYS.SETTINGS]: next });
  return next;
}

export async function getUsageStats(): Promise<UsageStats> {
  const res = await chrome.storage.local.get(KEYS.USAGE);
  const stored = (res[KEYS.USAGE] as UsageStats | undefined) ?? emptyUsage();
  const today = todayKey();
  const normalized = emptyUsage();

  (['chatgpt', 'claude', 'gemini', 'custom'] as ProviderId[]).forEach((id) => {
    const item = stored[id];
    if (item && item.date === today) {
      normalized[id] = item;
    }
  });
  return normalized;
}

export async function recordUsage(provider: ProviderId, characters: number): Promise<UsageStats> {
  const stats = await getUsageStats();
  stats[provider] = {
    date: todayKey(),
    requests: stats[provider].requests + 1,
    characters: stats[provider].characters + characters,
  };
  await chrome.storage.local.set({ [KEYS.USAGE]: stats });
  return stats;
}

export async function getHistory(): Promise<HistoryItem[]> {
  const res = await chrome.storage.local.get(KEYS.HISTORY);
  return (res[KEYS.HISTORY] as HistoryItem[] | undefined) ?? [];
}

export async function appendHistory(item: Omit<HistoryItem, 'id' | 'createdAt'>): Promise<HistoryItem> {
  const list = await getHistory();
  const entry: HistoryItem = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  const deduped = list.filter(
    (h) => !(h.sourceText === entry.sourceText && h.targetLanguage === entry.targetLanguage && h.provider === entry.provider),
  );
  const next = [entry, ...deduped].slice(0, MAX_HISTORY);
  await chrome.storage.local.set({ [KEYS.HISTORY]: next });
  return entry;
}

export async function clearHistory(): Promise<void> {
  await chrome.storage.local.set({ [KEYS.HISTORY]: [] });
}

export async function loadPersistedCache(): Promise<[string, CacheEntry][]> {
  const res = await chrome.storage.local.get(KEYS.CACHE);
  return (res[KEYS.CACHE] as [string, CacheEntry][] | undefined) ?? [];
}

export async function savePersistedCache(entries: [string, CacheEntry][]): Promise<void> {
  await chrome.storage.local.set({ [KEYS.CACHE]: entries.slice(-400) });
}

export async function clearPersistedCache(): Promise<void> {
  await chrome.storage.local.remove(KEYS.CACHE);
}
