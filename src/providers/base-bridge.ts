import type { BridgeAuthResult, BridgeMessage, WebProviderId } from '../shared/types';

export interface BridgeHandlers {
  providerId: WebProviderId;
  checkAuth: () => Promise<BridgeAuthResult>;
  translate: (
    prompt: string,
    onChunk: (fullText: string) => void,
    signal: AbortSignal,
  ) => Promise<string>;
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new DOMException('Aborted', 'AbortError'));
    };
    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function waitForElement<T extends Element = HTMLElement>(
  selectors: string[],
  timeoutMs = 15000,
  signal?: AbortSignal,
): Promise<T | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    for (const selector of selectors) {
      const el = document.querySelector<T>(selector);
      if (el) return el;
    }
    await sleep(200, signal);
  }
  return null;
}

/**
 * Reliably sets text inside either a <textarea> or a contenteditable / ProseMirror / Quill editor.
 */
export function setEditorText(el: HTMLElement, text: string): void {
  el.focus();

  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    const proto =
      el instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return;
  }

  // contenteditable (ProseMirror / Quill / Lexical)
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(el);
  selection?.removeAllRanges();
  selection?.addRange(range);

  // Use execCommand('insertText') when available because ProseMirror & Quill intercept it cleanly
  const inserted = document.execCommand?.('insertText', false, text);
  if (!inserted || !el.textContent?.trim()) {
    el.textContent = text;
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        inputType: 'insertText',
        data: text,
      }),
    );
  }
}

export function looksLikeRateLimit(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('too many requests') ||
    lower.includes('rate limit') ||
    lower.includes('usage cap') ||
    lower.includes('message limit') ||
    lower.includes('reached your limit') ||
    lower.includes('quota exceeded')
  );
}

/**
 * Registers the standard SubTrans bridge listeners inside an AI provider tab.
 */
export function registerProviderBridge(handlers: BridgeHandlers): void {
  const activeControllers = new Map<string, AbortController>();

  // Lightweight request/response messages (ping, auth check)
  chrome.runtime.onMessage.addListener(
    (msg: BridgeMessage, _sender, sendResponse) => {
      if (msg.type === 'BRIDGE_PING') {
        sendResponse({ ok: true, provider: handlers.providerId });
        return false;
      }

      if (msg.type === 'BRIDGE_CHECK_AUTH') {
        handlers
          .checkAuth()
          .then((res) => sendResponse(res))
          .catch((err: unknown) =>
            sendResponse({
              loggedIn: false,
              reason: err instanceof Error ? err.message : String(err),
            }),
          );
        return true;
      }

      if (msg.type === 'BRIDGE_ABORT') {
        const ctrl = activeControllers.get(msg.requestId);
        ctrl?.abort();
        activeControllers.delete(msg.requestId);
        sendResponse({ ok: true });
        return false;
      }

      return false;
    },
  );

  // Streaming translation over persistent port from background
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== `subtrans-bridge-${handlers.providerId}`) return;

    port.onMessage.addListener(async (msg: BridgeMessage) => {
      if (msg.type === 'BRIDGE_ABORT') {
        activeControllers.get(msg.requestId)?.abort();
        activeControllers.delete(msg.requestId);
        return;
      }

      if (msg.type !== 'BRIDGE_TRANSLATE') return;

      const controller = new AbortController();
      activeControllers.set(msg.requestId, controller);

      port.onDisconnect.addListener(() => {
        controller.abort();
        activeControllers.delete(msg.requestId);
      });

      try {
        let lastEmitted = '';
        const finalText = await handlers.translate(
          msg.prompt,
          (fullText) => {
            if (controller.signal.aborted) return;
            if (fullText !== lastEmitted) {
              lastEmitted = fullText;
              try {
                port.postMessage({
                  type: 'chunk',
                  requestId: msg.requestId,
                  provider: handlers.providerId,
                  fullText,
                });
              } catch {
                controller.abort();
              }
            }
          },
          controller.signal,
        );

        if (!controller.signal.aborted) {
          port.postMessage({
            type: 'done',
            requestId: msg.requestId,
            provider: handlers.providerId,
            fullText: finalText,
          });
        }
      } catch (err: unknown) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        const message = err instanceof Error ? err.message : String(err);
        let code: 'LOGIN_REQUIRED' | 'RATE_LIMITED' | 'TIMEOUT' | 'CANCELLED' | 'UNKNOWN' = 'UNKNOWN';

        if (isAbort) {
          code = 'CANCELLED';
        } else if (message.startsWith('LOGIN_REQUIRED')) {
          code = 'LOGIN_REQUIRED';
        } else if (message.startsWith('RATE_LIMITED') || looksLikeRateLimit(message)) {
          code = 'RATE_LIMITED';
        } else if (message.startsWith('TIMEOUT')) {
          code = 'TIMEOUT';
        }

        try {
          port.postMessage({
            type: 'error',
            requestId: msg.requestId,
            provider: handlers.providerId,
            code,
            message: message.replace(/^(LOGIN_REQUIRED|RATE_LIMITED|TIMEOUT):\s*/, ''),
          });
        } catch {
          // port already disconnected
        }
      } finally {
        activeControllers.delete(msg.requestId);
      }
    });
  });
}
