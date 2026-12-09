import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import { buildFallbackChain } from '../src/background/provider-manager';

describe('buildFallbackChain', () => {
  it('returns only the primary provider when autoFallback is disabled', () => {
    const chain = buildFallbackChain('claude', {
      ...DEFAULT_SETTINGS,
      autoFallback: false,
    });
    expect(chain).toEqual(['claude']);
  });

  it('returns deduplicated fallback order starting with primary provider', () => {
    const chain = buildFallbackChain('claude', {
      ...DEFAULT_SETTINGS,
      autoFallback: true,
      fallbackOrder: ['chatgpt', 'claude', 'gemini'],
    });
    expect(chain).toEqual(['claude', 'chatgpt', 'gemini']);
  });

  it('appends custom endpoint when enabled', () => {
    const chain = buildFallbackChain('chatgpt', {
      ...DEFAULT_SETTINGS,
      autoFallback: true,
      customEndpoint: {
        ...DEFAULT_SETTINGS.customEndpoint,
        enabled: true,
      },
    });
    expect(chain).toEqual(['chatgpt', 'claude', 'gemini', 'custom']);
  });
});
