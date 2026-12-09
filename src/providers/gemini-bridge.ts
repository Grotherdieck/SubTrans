import {
  looksLikeRateLimit,
  registerProviderBridge,
  setEditorText,
  sleep,
  waitForElement,
} from './base-bridge';
import type { BridgeAuthResult } from '../shared/types';

async function checkGeminiAuth(): Promise<BridgeAuthResult> {
  const url = window.location.href;
  if (url.includes('accounts.google.com')) {
    return { loggedIn: false, reason: 'Redirected to Google Sign-In' };
  }

  // Wait briefly for Gemini SPA shell to mount
  const editor = await waitForElement<HTMLElement>(
    [
      'rich-textarea .ql-editor',
      'rich-textarea [contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
    ],
    4000,
  );

  const signInLink = document.querySelector<HTMLAnchorElement>(
    'a[href*="accounts.google.com/ServiceLogin"]',
  );
  if (signInLink && !editor) {
    return { loggedIn: false, reason: 'Google account not signed in' };
  }

  if (editor) {
    const accountBtn = document.querySelector<HTMLElement>(
      'a[aria-label*="Google Account" i], a[aria-label*="Google 账号"], button[aria-label*="Google Account" i]',
    );
    const label = accountBtn?.getAttribute('aria-label') || 'Gemini';
    const emailMatch = label.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    return {
      loggedIn: true,
      accountLabel: emailMatch ? emailMatch[0] : 'Gemini',
    };
  }

  return { loggedIn: false, reason: 'Gemini composer not ready' };
}

function getGeminiResponses(): HTMLElement[] {
  const selectors = [
    'model-response message-content',
    'model-response .markdown',
    '.response-container .markdown',
    'message-content',
  ];
  for (const sel of selectors) {
    const found = Array.from(document.querySelectorAll<HTMLElement>(sel));
    if (found.length > 0) return found;
  }
  return [];
}

function isGeminiStreaming(): boolean {
  return Boolean(
    document.querySelector(
      'button[aria-label*="Stop" i], button[aria-label*="停止"], .stop-icon, mat-icon[fonticon="stop"]',
    ),
  );
}

async function translateWithGemini(
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const auth = await checkGeminiAuth();
  if (!auth.loggedIn) {
    throw new Error('LOGIN_REQUIRED: Please sign in to Gemini first.');
  }

  const editor = await waitForElement<HTMLElement>(
    [
      'rich-textarea .ql-editor',
      'rich-textarea [contenteditable="true"]',
      'div[contenteditable="true"][role="textbox"]',
    ],
    15000,
    signal,
  );

  if (!editor) {
    throw new Error('Gemini input box not found.');
  }

  const prevCount = getGeminiResponses().length;
  setEditorText(editor, prompt);
  await sleep(220, signal);

  const sendBtn = await waitForElement<HTMLButtonElement>(
    [
      'button.send-button:not([disabled])',
      'button[aria-label*="Send" i]:not([disabled])',
      'button[aria-label*="发送"]:not([disabled])',
      'button[mattooltip*="Send" i]:not([disabled])',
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

  const deadline = Date.now() + 90_000;
  let lastText = '';
  let stableSince = 0;

  while (Date.now() < deadline) {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const responses = getGeminiResponses();
    if (responses.length > prevCount) {
      const latest = responses[responses.length - 1];
      const text = latest.innerText.trim();
      if (text && text !== lastText) {
        lastText = text;
        stableSince = Date.now();
        onChunk(text);
      }

      if (!isGeminiStreaming() && lastText && stableSince > 0 && Date.now() - stableSince >= 950) {
        if (looksLikeRateLimit(lastText)) {
          throw new Error(`RATE_LIMITED: ${lastText}`);
        }
        return lastText;
      }
    }

    await sleep(180, signal);
  }

  if (lastText) return lastText;
  throw new Error('TIMEOUT: Gemini took too long to respond.');
}

registerProviderBridge({
  providerId: 'gemini',
  checkAuth: checkGeminiAuth,
  translate: translateWithGemini,
});
