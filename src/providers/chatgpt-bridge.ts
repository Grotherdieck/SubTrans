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
  const byRole = Array.from(
    document.querySelectorAll<HTMLElement>('[data-message-author-role="assistant"]'),
  );
  if (byRole.length > 0) return byRole;

  // Fallback for newer ChatGPT DOM structures
  return Array.from(
    document.querySelectorAll<HTMLElement>('article[data-testid^="conversation-turn-"] .markdown'),
  );
}

function extractMessageText(el: HTMLElement): string {
  const markdown = el.querySelector<HTMLElement>('.markdown, .prose');
  const target = markdown ?? el;
  return (target.innerText || target.textContent || '').trim();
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
  let targetNode: HTMLElement | null = null;
  let lastText = '';
  let stableSince = 0;

  while (Date.now() < deadline) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const messages = getAssistantMessages();
    if (messages.length > prevCount) {
      targetNode = messages[messages.length - 1];
      const currentText = extractMessageText(targetNode);
      if (currentText && currentText !== lastText) {
        lastText = currentText;
        stableSince = Date.now();
        onChunk(currentText);
      }

      const generating = isGenerating();
      const stableMs = stableSince > 0 ? Date.now() - stableSince : 0;
      const doneNormally = !generating && Boolean(lastText) && stableMs >= 800;
      const doneByStability = Boolean(lastText) && stableMs >= 2600;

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

    await sleep(160, signal);
  }

  if (lastText) return lastText;
  throw new Error('TIMEOUT: ChatGPT took too long to respond.');
}

registerProviderBridge({
  providerId: 'chatgpt',
  checkAuth: checkChatGPTAuth,
  translate: translateWithChatGPT,
});
