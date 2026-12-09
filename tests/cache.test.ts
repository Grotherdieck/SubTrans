import { describe, expect, it } from 'vitest';
import { TranslationCache } from '../src/shared/cache';

describe('TranslationCache', () => {
  it('stores and retrieves normalized keys', () => {
    const cache = new TranslationCache(10, 60_000);
    const k1 = TranslationCache.makeKey({
      text: '  Hello   world  ',
      targetLanguage: 'zh-CN',
      style: 'natural',
      provider: 'chatgpt',
    });
    const k2 = TranslationCache.makeKey({
      text: 'Hello world',
      targetLanguage: 'zh-CN',
      style: 'natural',
      provider: 'chatgpt',
    });
    expect(k1).toBe(k2);
    cache.set(k1, '你好世界', 1000);
    expect(cache.get(k2, 2000)).toBe('你好世界');
  });

  it('evicts least recently used entry when exceeding maxEntries', () => {
    const cache = new TranslationCache(2, 60_000);
    cache.set('a', '1', 100);
    cache.set('b', '2', 100);
    // Access 'a' so 'b' becomes LRU
    expect(cache.get('a', 150)).toBe('1');
    cache.set('c', '3', 200);
    expect(cache.get('b', 250)).toBeUndefined();
    expect(cache.get('a', 250)).toBe('1');
    expect(cache.get('c', 250)).toBe('3');
  });

  it('expires entries past TTL and skips expired entries during hydrate', () => {
    const cache = new TranslationCache(10, 1000);
    cache.set('k', 'v', 1000);
    expect(cache.get('k', 2500)).toBeUndefined();

    const fresh = new TranslationCache(10, 1000);
    fresh.hydrate(
      [
        ['old', { value: 'stale', timestamp: 100 }],
        ['new', { value: 'fresh', timestamp: 1900 }],
      ],
      2000,
    );
    expect(fresh.size).toBe(1);
    expect(fresh.get('new', 2000)).toBe('fresh');
  });
});
