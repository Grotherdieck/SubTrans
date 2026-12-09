import { describe, expect, it } from 'vitest';
import {
  chunkBlocks,
  extractTranslatableBlocks,
  isTranslatableText,
} from '../src/content/dom-extractor';

describe('dom-extractor', () => {
  it('filters out non-translatable noise strings', () => {
    expect(isTranslatableText('12345.67')).toBe(false);
    expect(isTranslatableText('https://github.com/Grotherdieck/SubTrans')).toBe(false);
    expect(isTranslatableText('ok')).toBe(false);
    expect(isTranslatableText('SubTrans translates pages cleanly.')).toBe(true);
    expect(isTranslatableText('这是一个优雅的翻译插件')).toBe(true);
  });

  it('extracts readable blocks while skipping code, nav, footer, and notranslate', () => {
    document.body.innerHTML = `
      <nav><p>Navigation Menu Item</p></nav>
      <main>
        <h1>Welcome to SubTrans</h1>
        <p>Translate with your own AI subscriptions seamlessly.</p>
        <pre><code>const x = "do not translate";</code></pre>
        <p class="notranslate">Keep this untouched</p>
        <p translate="no">Also untouched</p>
        <ul>
          <li><p>Nested paragraph inside list item</p></li>
          <li>Direct list item text</li>
        </ul>
      </main>
      <footer><p>Copyright 2026</p></footer>
    `;

    const blocks = extractTranslatableBlocks(document.body);
    const texts = blocks.map((b) => b.text);

    expect(texts).toEqual([
      'Welcome to SubTrans',
      'Translate with your own AI subscriptions seamlessly.',
      'Nested paragraph inside list item',
      'Direct list item text',
    ]);
  });

  it('skips paragraphs already written in Chinese when targetLanguage is zh-CN', () => {
    document.body.innerHTML = `
      <main>
        <p>Translate web pages with your own AI subscriptions.</p>
        <p>用你自己的 AI 订阅账号进行优雅翻译。</p>
      </main>
    `;
    const blocks = extractTranslatableBlocks(document.body, 'zh-CN');
    expect(blocks.map((b) => b.text)).toEqual([
      'Translate web pages with your own AI subscriptions.',
    ]);
  });

  it('extracts readable SPA leaf div/a/span text blocks (e.g. GitLab/Codebase commit lists)', () => {
    document.body.innerHTML = `
      <main>
        <div class="commit-row">
          <a href="/commit/1">Route Feishu operations by app permissions and verify logs</a>
          <span class="badge">master</span>
          <span>2 hours ago</span>
        </div>
        <div class="repo-desc">Automated DevOps agent for desktop build verification.</div>
        <div class="zh-label">合并请求与代码评审</div>
      </main>
    `;
    const blocks = extractTranslatableBlocks(document.body, 'zh-CN');
    expect(blocks.map((b) => b.text)).toEqual([
      'Route Feishu operations by app permissions and verify logs',
      'Automated DevOps agent for desktop build verification.',
    ]);
  });

  it('chunks blocks respecting maxItems and maxChars', () => {
    const items = [
      { text: 'a'.repeat(500) },
      { text: 'b'.repeat(500) },
      { text: 'c'.repeat(500) },
      { text: 'd'.repeat(200) },
    ];
    const batches = chunkBlocks(items, 5, 1000);
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(2);
    expect(batches[1]).toHaveLength(2);
  });
});
