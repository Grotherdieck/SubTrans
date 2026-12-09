import { describe, expect, it } from 'vitest';
import {
  cleanChatGPTText,
  extractReplyAfterPromptFromText,
} from '../src/providers/chatgpt-parser';

describe('chatgpt-parser', () => {
  it('returns empty string while ChatGPT Chinese Thinking model is still thinking', () => {
    const thinkingDump = `
正在思考
正在思考
ChatGPT 可能会出错。请核查重要信息。
最新一条回复
    `;
    expect(cleanChatGPTText(thinkingDump)).toBe('');
  });

  it('returns empty string for English Thinking state', () => {
    expect(cleanChatGPTText('Thinking...\nChatGPT can make mistakes. Check important info.')).toBe('');
    expect(cleanChatGPTText('Thought for 4 seconds')).toBe('');
  });

  it('extracts clean translation after Thinking completes with Chinese UI footer', () => {
    const prompt = [
      'You are a professional translator.',
      '<source>',
      'Translate web pages using your own AI subscriptions',
      '</source>',
    ].join('\n');

    const fullMain = `
You are a professional translator.
<source>
Translate web pages using your own AI subscriptions
</source>
已思考 4 秒
使用你自己的 AI 订阅翻译网页
ChatGPT 可能会出错。请核查重要信息。
最新一条回复
    `;

    expect(extractReplyAfterPromptFromText(fullMain, prompt)).toBe(
      '使用你自己的 AI 订阅翻译网页',
    );
  });

  it('extracts clean batch [[N]] lines without clipping words like Search or Reason', () => {
    const prompt = 'Translate each numbered line\n[[0]] Search repositories\n[[1]] Reason carefully';
    const fullMain = `
Translate each numbered line
[[0]] Search repositories
[[1]] Reason carefully
正在思考
[[0]] Search 仓库搜索
[[1]] Reason 认真推理
ChatGPT 可能会出错。请核查重要信息。
    `;

    expect(extractReplyAfterPromptFromText(fullMain, prompt)).toBe(
      '[[0]] Search 仓库搜索\n[[1]] Reason 认真推理',
    );
  });

  it('does NOT clip reply when the last translated line is identical to the source line (e.g. CSS 4.6%)', () => {
    const prompt = [
      'Translate each numbered line below into Simplified Chinese.',
      '[[0]] About',
      '[[1]] CSS 4.6%',
    ].join('\n');

    const fullMain = `
你说：
Translate each numbered line below into Simplified Chinese.
[[0]] About
[[1]] CSS 4.6%
ChatGPT 说：

[[0]] 关于
[[1]] CSS 4.6%

ChatGPT 可能会出错。请核查重要信息。
最新一条回复
    `;

    expect(extractReplyAfterPromptFromText(fullMain, prompt)).toBe(
      '[[0]] 关于\n[[1]] CSS 4.6%',
    );
  });
});
