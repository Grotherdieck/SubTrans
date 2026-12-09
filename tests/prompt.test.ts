import { describe, expect, it } from 'vitest';
import {
  buildBatchTranslationPrompt,
  buildSingleTranslationPrompt,
  parseBatchTranslationOutput,
  resolveEffectiveTargetLanguage,
  stripModelBoilerplate,
} from '../src/shared/prompt';

describe('prompt helpers', () => {
  it('flips target language to secondary when text is already Chinese', () => {
    expect(resolveEffectiveTargetLanguage('这是一段纯中文测试文本', 'zh-CN', 'en')).toBe('en');
    expect(resolveEffectiveTargetLanguage('This is English text.', 'zh-CN', 'en')).toBe('zh-CN');
  });

  it('flips target language to secondary when target is English and text is English', () => {
    expect(resolveEffectiveTargetLanguage('Hello world from SubTrans', 'en', 'zh-CN')).toBe('zh-CN');
  });

  it('builds single translation prompt with style and context', () => {
    const prompt = buildSingleTranslationPrompt({
      text: 'Hello world',
      targetLanguage: 'zh-CN',
      style: 'academic',
      context: 'Research paper abstract',
    });
    expect(prompt).toContain('Simplified Chinese');
    expect(prompt).toContain('scholarly');
    expect(prompt).toContain('<source>\nHello world\n</source>');
    expect(prompt).toContain('Research paper abstract');
  });

  it('builds and parses Markdown-safe [[N]] batch translation output', () => {
    const items = [
      { id: 'blk-0', text: 'First paragraph.' },
      { id: 'blk-1', text: 'Second paragraph.' },
    ];
    const prompt = buildBatchTranslationPrompt({
      items,
      targetLanguage: 'zh-CN',
      style: 'natural',
    });
    expect(prompt).toContain('[[0]] First paragraph.');
    expect(prompt).toContain('[[1]] Second paragraph.');

    const raw = '[[0]] 第一段。\n[[1]] 第二段。';
    const parsed = parseBatchTranslationOutput(raw, items);
    expect(parsed.get('blk-0')).toBe('第一段。');
    expect(parsed.get('blk-1')).toBe('第二段。');

    // Legacy XML fallback still works
    const legacy = '```xml\n<t id="0">第一段。</t>\n<t id="1">第二段。</t>\n```';
    const parsedLegacy = parseBatchTranslationOutput(legacy, items);
    expect(parsedLegacy.get('blk-0')).toBe('第一段。');
    expect(parsedLegacy.get('blk-1')).toBe('第二段。');
  });

  it('falls back to line-by-line parsing when AI omits XML tags', () => {
    const items = [
      { id: 'a', text: 'One' },
      { id: 'b', text: 'Two' },
    ];
    const parsed = parseBatchTranslationOutput('1. 一\n2. 二', items);
    expect(parsed.get('a')).toBe('一');
    expect(parsed.get('b')).toBe('二');
  });

  it('strips accidental markdown fences and XML wrappers', () => {
    expect(stripModelBoilerplate('```markdown\n你好世界\n```')).toBe('你好世界');
    expect(stripModelBoilerplate('<translation>你好世界</translation>')).toBe('你好世界');
  });
});
