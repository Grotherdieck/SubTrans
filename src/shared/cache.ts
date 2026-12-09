export interface CacheEntry {
  value: string;
  timestamp: number;
}

/**
 * Lightweight, deterministic LRU + TTL translation cache.
 * Saves user AI subscription quota when re-visiting or scrolling back on pages.
 */
export class TranslationCache {
  private map = new Map<string, CacheEntry>();
  private readonly maxEntries: number;
  private readonly ttlMs: number;

  constructor(maxEntries = 600, ttlMs = 1000 * 60 * 60 * 24 * 7) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
  }

  static makeKey(params: {
    text: string;
    targetLanguage: string;
    style: string;
    provider: string;
  }): string {
    const normalized = params.text.trim().replace(/\s+/g, ' ');
    return `${params.provider}|${params.targetLanguage}|${params.style}|${normalized}`;
  }

  get(key: string, now = Date.now()): string | undefined {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (now - entry.timestamp > this.ttlMs) {
      this.map.delete(key);
      return undefined;
    }
    // Refresh LRU order
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: string, value: string, now = Date.now()): void {
    if (this.map.has(key)) {
      this.map.delete(key);
    }
    this.map.set(key, { value, timestamp: now });
    if (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }

  serialize(): [string, CacheEntry][] {
    return Array.from(this.map.entries());
  }

  hydrate(entries: [string, CacheEntry][], now = Date.now()): void {
    this.map.clear();
    for (const [key, entry] of entries) {
      if (now - entry.timestamp <= this.ttlMs) {
        this.map.set(key, entry);
      }
    }
  }
}
