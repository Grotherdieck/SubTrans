import {
  looksLikeRateLimit,
  registerProviderBridge,
  setEditorText,
  sleep,
  waitForElement,
} from './base-bridge';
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
    '[data-message-author-role="assistant"]',
    '[data-turn="assistant"]',
    '[data-testid^="conversation-turn-"] .markdown',
    'main .markdown',
    'main .prose',
  ];
  for (const sel of selectors) {
    const found = Array.from(document.querySelectorAll<HTMLElement>(sel));
    if (found.length > 0) return found;
  }
  return [];
}

function extractMessageText(el: HTMLElement): string {
  const markdown = el.querySelector<HTMLElement>('.markdown, .prose');
  const target = markdown ?? el;
  return (target.innerText || target.textContent || '').trim();
}

/**
 * Selector-proof fallback: extracts the assistant reply rendered in <main>
 * immediately after the tail of our submitted prompt.
 */
function extractReplyAfterPrompt(prompt: string): string {
  const main = document.querySelector<HTMLElement>('main') ?? document.body;
  const full = (main.innerText || main.textContent || '').trim();
  if (!full) return '';

  const promptLines = prompt
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const anchor = promptLines[promptLines.length - 1];
  if (!anchor) return '';

  const idx = full.lastIndexOf(anchor);
  if (idx === -1) return '';

  let after = full.slice(idx + anchor.length).trim();
  if (!after) return '';

  // Strip common ChatGPT composer/footer UI lines at the bottom of <main>
  const noisePatterns = [
    /\n*(?:ChatGPT can make mistakes|ChatGPT 可能会犯错|Ask anything|Message ChatGPT|有问题，尽管问|Temporary Chat|临时聊天|Search|Reason|Attach)[\s\S]*$/i,
    /^(?:Copy|Edit|复制|编辑|Thought for[^\n]*|已思考[^\n]*)\s*\n+/i,
  ];
  for (const re of noisePatterns) {
    after = after.replace(re, '').trim();
  }
  return after;
}

function isVisibleButton(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function isGenerating(): boolean {
  const stopBtn = document.querySelector('button[data-testid="stop-button"]');
  return isVisibleButton(stopBtn);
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
      'textarea[data-id="root"]',
      'div[contenteditable="true"].ProseMirror',
    ],
    15000,
    signal,
  );

  if (!editor) {
    throw new Error('ChatGPT input box not found. Try refreshing the ChatGPT tab.');
  }

  const prevCount = getAssistantMessages().length;
  setEditorText(editor, prompt);
  await sleep(180, signal);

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

  // Wait for the new assistant turn to appear and finish streaming
  const deadline = Date.now() + 90_000;
  let lastText = '';
  let stableSince = 0;

  while (Date.now() < deadline) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const messages = getAssistantMessages();
    let currentText = '';
    if (messages.length > prevCount) {
      currentText = extractMessageText(messages[messages.length - 1]);
    }
    // Selector-proof fallback if ChatGPT changed its turn/markdown DOM attributes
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
      const stableMs = stableSince > 0 ? Date.now() - stableSince : 0;
      const doneNormally = !generating && stableMs >= 800;
      const doneByStability = stableMs >= 2400;

      if (doneNormally || doneByStability) {
        if (looksLikeRateLimit(lastText)) {
          throw new Error(`RATE_LIMITED: ${lastText}`);
        }
        return lastText;
      }
    } else {
      // Check if an error / rate-limit toast appeared
      const alertEl = document.querySelector<HTMLElement>('[role="alert"]');
      if (alertEl && looksLikeRateLimit(alertEl.innerText)) {
        throw new Error(`RATE_LIMITED: ${alertEl.innerText.trim()}`);
      }
    }

    await sleep(180, signal);
  }

  if (lastText) return lastText;
  throw new Error('TIMEOUT: ChatGPT took too long to respond.');
}

registerProviderBridge({
  providerId: 'chatgpt',
  checkAuth: checkChatGPTAuth,
  translate: translateWithChatGPT,
});
