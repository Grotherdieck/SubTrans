import { PORT_NAME_TRANSLATE } from './constants';
import type {
  RuntimeMessage,
  StreamEvent,
  TranslationRequest,
} from './types';

export function sendRuntimeMessage<T = unknown>(message: RuntimeMessage): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(response as T);
    });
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
  const port = chrome.runtime.connect({ name: PORT_NAME_TRANSLATE });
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
