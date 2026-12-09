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

  let closed = false;
  let port: chrome.runtime.Port | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let retried = false;

  const stopHeartbeat = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const connect = () => {
    if (closed) return;
    const startedAt = Date.now();
    let receivedAny = false;

    try {
      port = chrome.runtime.connect({ name: PORT_NAME_TRANSLATE });
    } catch {
      onEvent({
        type: 'error',
        requestId,
        provider: request.provider ?? 'chatgpt',
        code: 'NETWORK',
        message: 'SubTrans was updated — please refresh this tab once.',
      });
      closed = true;
      return;
    }

    // Keep MV3 Service Worker alive during long AI responses (prevents 30s idle termination)
    stopHeartbeat();
    heartbeatTimer = setInterval(() => {
      if (closed || !port) {
        stopHeartbeat();
        return;
      }
      try {
        port.postMessage({ type: 'KEEPALIVE', requestId });
      } catch {
        stopHeartbeat();
      }
    }, 10_000);

    port.onMessage.addListener((msg: StreamEvent | { type: 'KEEPALIVE_ACK' }) => {
      if (closed || msg.type === 'KEEPALIVE_ACK') return;
      receivedAny = true;
      onEvent(msg);
      if (msg.type === 'done' || msg.type === 'error') {
        closed = true;
        stopHeartbeat();
        try {
          port?.disconnect();
        } catch {
          // ignore
        }
      }
    });

    port.onDisconnect.addListener(() => {
      stopHeartbeat();
      if (closed) return;
      const errMsg = chrome.runtime.lastError?.message;
      // Auto-retry once if Service Worker dropped right on cold wake-up before any chunk arrived
      if (!receivedAny && !retried && Date.now() - startedAt < 4000 && isExtensionContextValid()) {
        retried = true;
        setTimeout(connect, 250);
        return;
      }
      closed = true;
      onEvent({
        type: 'error',
        requestId,
        provider: request.provider ?? 'chatgpt',
        code: 'NETWORK',
        message: errMsg || 'Connection to SubTrans service interrupted. Please try again.',
      });
    });

    port.postMessage({
      type: 'START_TRANSLATE',
      payload: { ...request, requestId },
    });
  };

  connect();

  return {
    cancel: () => {
      if (closed) return;
      closed = true;
      stopHeartbeat();
      try {
        port?.postMessage({ type: 'CANCEL_TRANSLATE', requestId });
        port?.disconnect();
      } catch {
        // ignore
      }
    },
  };
}
