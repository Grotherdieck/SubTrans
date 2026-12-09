import { PORT_NAME_TRANSLATE } from './constants';
import type {
  RuntimeMessage,
  StreamEvent,
  TranslationRequest,
} from './types';

export function isExtensionContextValid(): boolean {
  try {
    return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
  } catch {
    return false;
  }
}

export function sendRuntimeMessage<T = unknown>(message: RuntimeMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!isExtensionContextValid()) {
      reject(new Error('Extension context invalidated.'));
      return;
    }
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response as T);
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export interface StreamHandle {
  cancel: () => void;
}

/**
 * Opens a streaming translation channel to the background service worker.
 */
export function streamTranslation(
  request: Omit<TranslationRequest, 'requestId'>,
  onEvent: (event: StreamEvent) => void,
): StreamHandle {
  const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  if (!isExtensionContextValid()) {
    queueMicrotask(() =>
      onEvent({
        type: 'error',
        requestId,
        provider: request.provider ?? 'chatgpt',
        code: 'NETWORK',
        message: 'SubTrans was updated — please refresh this tab once.',
      }),
    );
    return { cancel: () => {} };
  }

  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connect({ name: PORT_NAME_TRANSLATE });
  } catch {
    queueMicrotask(() =>
      onEvent({
        type: 'error',
        requestId,
        provider: request.provider ?? 'chatgpt',
        code: 'NETWORK',
        message: 'SubTrans was updated — please refresh this tab once.',
      }),
    );
    return { cancel: () => {} };
  }
  let closed = false;

  port.onMessage.addListener((msg: StreamEvent) => {
    if (closed) return;
    onEvent(msg);
    if (msg.type === 'done' || msg.type === 'error') {
      closed = true;
      try {
        port.disconnect();
      } catch {
        // ignore
      }
    }
  });

  port.onDisconnect.addListener(() => {
    if (!closed) {
      closed = true;
      onEvent({
        type: 'error',
        requestId,
        provider: request.provider ?? 'chatgpt',
        code: 'NETWORK',
        message: chrome.runtime.lastError?.message || 'Connection to SubTrans service interrupted.',
      });
    }
  });

  port.postMessage({
    type: 'START_TRANSLATE',
    payload: { ...request, requestId },
  });

  return {
    cancel: () => {
      if (closed) return;
      closed = true;
      try {
        port.postMessage({ type: 'CANCEL_TRANSLATE', requestId });
        port.disconnect();
      } catch {
        // ignore
      }
    },
  };
}
