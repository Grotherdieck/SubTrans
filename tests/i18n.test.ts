import { describe, expect, it } from 'vitest';
import { DICTIONARY, getMessages } from '../src/shared/i18n';

describe('i18n dictionary', () => {
  it('has identical non-empty keys in both zh-CN and en', () => {
    const zhKeys = Object.keys(DICTIONARY['zh-CN']).sort();
    const enKeys = Object.keys(DICTIONARY.en).sort();
    expect(zhKeys).toEqual(enKeys);

    for (const key of zhKeys) {
      expect(DICTIONARY['zh-CN'][key as keyof typeof DICTIONARY.en].trim().length).toBeGreaterThan(0);
      expect(DICTIONARY.en[key as keyof typeof DICTIONARY.en].trim().length).toBeGreaterThan(0);
    }
  });

  it('resolves explicit locales accurately', () => {
    expect(getMessages('zh-CN').appName).toBe('SubTrans');
    expect(getMessages('en').translate).toBe('Translate');
  });
});
