import {
  looksLikeRateLimit,
  registerProviderBridge,
  setEditorText,
  sleep,
  waitForElement,
} from './base-bridge';
import { cleanChatGPTText, extractReplyAfterPromptFromText } from './chatgpt-parser';
import type { BridgeAuthResult } from '../shared/types';

async function checkChatGPTAuth(): Promise<BridgeAuthResult> {
  try {
    const res = await fetch('/api/auth/session', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      return { loggedIn: false, reason: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as {
      user?: { email?: string; name?: string };
      accessToken?: string;
    };
    if (data?.user && data?.accessToken) {
      return {
        loggedIn: true,
        accountLabel: data.user.email || data.user.name || 'ChatGPT',
      };
    }
    return { loggedIn: false, reason: 'No active session' };
  } catch (err) {
    return {
      loggedIn: false,
      reason: err instanceof Error ? err.message : 'Session check failed',
    };
  }
}

function getAssistantMessages(): HTMLElement[] {
  const selectors = [
    '[data-dil-response]',
    '[data-markdown-copy="contents"]',
    '[data-message-author-role="assistant"]',
    '[data-turn="assistant"]',
    '[data-testid^="conversation-turn-"] .markdown',
  ];
  for (const sel of selectors) {
    const found = Array.from(document.querySelectorAll<HTMLElement>(sel));
    if (found.length > 0) return found;
  }
  return [];
}

function extractMessageText(el: HTMLElement): string {
  // Prefer the actual answer .markdown container (avoids thinking-summary header buttons)
  const markdowns = Array.from(el.querySelectorAll<HTMLElement>('.markdown, .prose'));
  if (markdowns.length > 0) {
    // Pick the last non-empty markdown block (reasoning models sometimes render thinking in an earlier block)
    for (let i = markdowns.length - 1; i >= 0; i--) {
      const cleaned = cleanChatGPTText(markdowns[i].innerText || markdowns[i].textContent || '');
      if (cleaned) return cleaned;
    }
  }
  return cleanChatGPTText(el.innerText || el.textContent || '');
}

function isVisibleElement(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isGenerating(): boolean {
  const stopSelectors = [
    'button[data-testid="stop-button"]',
    'button[aria-label="Stop streaming"]',
    'button[aria-label="Stop generating"]',
    'button[aria-label="停止流式传输"]',
    'button[aria-label="停止生成"]',
    'button[aria-label="停止"]',
  ];
  return stopSelectors.some((sel) => isVisibleElement(document.querySelector(sel)));
}

function getCompletionCopyCount(): number {
  return document.querySelectorAll(
    'main button[data-testid="copy-turn-action-button"], main button[aria-label="Copy"], main button[aria-label="复制"]',
  ).length;
}

let instantEnsured = false;

/**
 * Switches ChatGPT's 2026 Thinking-Effort slider to level 0 ("即时" / Instant) once per tab session
 * so translations respond in ~1-2s without wasting time on reasoning.
 */
async function ensureInstantMode(signal: AbortSignal): Promise<void> {
  if (instantEnsured) return;
  try {
    const switcher =
      document.querySelector<HTMLButtonElement>('button[aria-label="选择 ChatGPT 模型"]') ??
      Array.from(document.querySelectorAll<HTMLButtonElement>('main button')).find((b) => {
        const aria = (b.getAttribute('aria-label') || '').toLowerCase();
        return aria.includes('model') || aria.includes('模型');
      });

    if (!switcher) return;
    const label = (switcher.innerText || '').trim();
    if (/(?:即时|instant|fast|off)/i.test(label)) {
      instantEnsured = true;
      return;
    }

    switcher.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }));
    switcher.click();
    await sleep(260, signal);

    const ctrlId = switcher.getAttribute('aria-controls');
    const menu = (ctrlId ? document.getElementById(ctrlId) : null) ?? document.querySelector('[role="menu"]');
    const slider = menu?.querySelector<HTMLElement>('[role="slider"]');
    if (slider) {
      slider.focus();
      for (let i = 0; i < 5; i++) {
        if (slider.getAttribute('aria-valuenow') === '0') break;
        slider.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowLeft',
            code: 'ArrowLeft',
            keyCode: 37,
            bubbles: true,
            cancelable: true,
          }),
        );
        await sleep(60, signal);
      }
      instantEnsured = true;
    }

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await sleep(120, signal);
  } catch {
    // Non-fatal: continue with current model if UI structure differs
  }
}

function extractReplyAfterPrompt(prompt: string): string {
  const main = document.querySelector<HTMLElement>('main') ?? document.body;
  const full = main.innerText || main.textContent || '';
  return extractReplyAfterPromptFromText(full, prompt);
}

async function translateWithChatGPT(
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const auth = await checkChatGPTAuth();
  if (!auth.loggedIn) {
    throw new Error('LOGIN_REQUIRED: Please sign in to ChatGPT first.');
  }

  const editor = await waitForElement<HTMLElement>(
    [
      '#prompt-textarea',
      'div[contenteditable="true"][id="prompt-textarea"]',
      'div[contenteditable="true"].ProseMirror',
      'main div[contenteditable="true"][role="textbox"]',
      'main div[contenteditable="true"]',
      'textarea[data-id="root"]',
    ],
    15000,
    signal,
  );

  if (!editor) {
    throw new Error('ChatGPT input box not found. Try refreshing the ChatGPT tab.');
  }

  // Ensure Instant (level 0 thinking) mode for fast translation
  await ensureInstantMode(signal);

  const prevCount = getAssistantMessages().length;
  const prevCopyCount = getCompletionCopyCount();
  setEditorText(editor, prompt);
  await sleep(90, signal);

  const sendBtn = await waitForElement<HTMLButtonElement>(
    [
      'button[data-testid="send-button"]:not([disabled])',
      'button[aria-label*="Send" i]:not([disabled])',
      'button[aria-label*="发送"]:not([disabled])',
    ],
    4000,
    signal,
  );

  if (sendBtn) {
    sendBtn.click();
  } else {
    editor.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        bubbles: true,
      }),
    );
  }

  // Wait for the new assistant turn to finish thinking and complete its answer
  const deadline = Date.now() + 120_000;
  let lastText = '';
  let stableSince = 0;

  while (Date.now() < deadline) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const messages = getAssistantMessages();
    let latestNode: HTMLElement | null = null;
    let currentText = '';

    if (messages.length > prevCount) {
      latestNode = messages[messages.length - 1];
      currentText = extractMessageText(latestNode);
    }

    // Only use <main> prompt-anchor fallback if structured assistant node didn't yield real text yet
    if (!currentText) {
      currentText = extractReplyAfterPrompt(prompt);
    }

    if (currentText) {
      if (currentText !== lastText) {
        lastText = currentText;
        stableSince = Date.now();
        onChunk(currentText);
      }

      const generating = isGenerating();
      const hasNewCopyAction = getCompletionCopyCount() > prevCopyCount;
      const stableMs = stableSince > 0 ? Date.now() - stableSince : 0;

      // Fast completion as soon as the new turn's Copy button appears or stop button disappears
      const doneByActions = hasNewCopyAction && !generating && stableMs >= 120;
      const doneNormally = !generating && stableMs >= 450;
      const doneByLongStability = stableMs >= 3200;

      if (doneByActions || doneNormally || doneByLongStability) {
        if (looksLikeRateLimit(lastText)) {
          throw new Error(`RATE_LIMITED: ${lastText}`);
        }
        return lastText;
      }
    } else {
      // Still thinking ("正在思考" / "Thinking") or waiting for first token — keep waiting!
      const alertEl = document.querySelector<HTMLElement>('[role="alert"]');
      if (alertEl && looksLikeRateLimit(alertEl.innerText)) {
        throw new Error(`RATE_LIMITED: ${alertEl.innerText.trim()}`);
      }
    }

    await sleep(100, signal);
  }

  if (lastText) return lastText;
  throw new Error('TIMEOUT: ChatGPT took too long to respond.');
}

registerProviderBridge({
  providerId: 'chatgpt',
  checkAuth: checkChatGPTAuth,
  translate: translateWithChatGPT,
});
