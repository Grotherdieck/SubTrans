import { PORT_NAME_TRANSLATE } from '../shared/constants';
import {
  clearHistory,
  getHistory,
  getSettings,
  getUsageStats,
  saveSettings,
} from '../shared/storage';
import type { RuntimeMessage, TranslationRequest } from '../shared/types';
import { ProviderManager } from './provider-manager';

const manager = new ProviderManager();

// Setup Context Menus on install/update
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'subtrans-translate-selection',
      title: 'SubTrans: Translate "%s"',
      contexts: ['selection'],
    });
    chrome.contextMenus.create({
      id: 'subtrans-toggle-page',
      title: 'SubTrans: Toggle Bilingual Page Translation',
      contexts: ['page'],
    });
    chrome.contextMenus.create({
      id: 'subtrans-open-sidepanel',
      title: 'SubTrans: Open Side Panel',
      contexts: ['page', 'selection'],
    });
  });
});

async function sendToTabWithAutoInject(tabId: number, message: RuntimeMessage): Promise<void> {
  try {
    await chrome.tabs.sendMessage(tabId, message);
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      await new Promise((r) => setTimeout(r, 120));
      await chrome.tabs.sendMessage(tabId, message);
    } catch {
      // Unsupported page (e.g. chrome://)
    }
  }
}

async function sendToActiveTab(message: RuntimeMessage): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  await sendToTabWithAutoInject(tab.id, message);
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'subtrans-translate-selection' && tab?.id) {
    await sendToTabWithAutoInject(tab.id, {
      type: 'TRANSLATE_SELECTION',
      text: info.selectionText,
    });
  } else if (info.menuItemId === 'subtrans-toggle-page' && tab?.id) {
    await sendToTabWithAutoInject(tab.id, { type: 'TOGGLE_PAGE_TRANSLATE' });
  } else if (info.menuItemId === 'subtrans-open-sidepanel' && tab?.windowId !== undefined) {
    chrome.sidePanel?.open?.({ windowId: tab.windowId }).catch(() => {});
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'translate-selection') {
    await sendToActiveTab({ type: 'TRANSLATE_SELECTION' });
  } else if (command === 'toggle-page-translate') {
    await sendToActiveTab({ type: 'TOGGLE_PAGE_TRANSLATE' });
  } else if (command === 'open-side-panel') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId !== undefined) {
      chrome.sidePanel?.open?.({ windowId: tab.windowId }).catch(() => {});
    }
  }
});

// Streaming translation port handler
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORT_NAME_TRANSLATE) return;
  const controllers = new Map<string, AbortController>();

  port.onDisconnect.addListener(() => {
    for (const ctrl of controllers.values()) {
      ctrl.abort();
    }
    controllers.clear();
  });

  port.onMessage.addListener((msg: { type: string; payload?: TranslationRequest; requestId?: string }) => {
    if (msg.type === 'KEEPALIVE') {
      try {
        port.postMessage({ type: 'KEEPALIVE_ACK' });
      } catch {
        // ignore
      }
      return;
    }

    if (msg.type === 'CANCEL_TRANSLATE' && msg.requestId) {
      controllers.get(msg.requestId)?.abort();
      controllers.delete(msg.requestId);
      return;
    }

    if (msg.type === 'START_TRANSLATE' && msg.payload) {
      const req = msg.payload;
      const controller = new AbortController();
      controllers.set(req.requestId, controller);

      manager
        .streamTranslate(
          req,
          (event) => {
            try {
              port.postMessage(event);
            } catch {
              controller.abort();
            }
          },
          controller.signal,
        )
        .catch((err: unknown) => {
          try {
            port.postMessage({
              type: 'error',
              requestId: req.requestId,
              provider: req.provider ?? 'chatgpt',
              code: 'UNKNOWN',
              message: err instanceof Error ? err.message : String(err),
            });
          } catch {
            // port already closed
          }
        })
        .finally(() => {
          controllers.delete(req.requestId);
        });
    }
  });
});

// Standard request/response runtime messages
chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
  (async () => {
    switch (msg.type) {
      case 'GET_SETTINGS':
        return getSettings();
      case 'SAVE_SETTINGS':
        return saveSettings(msg.settings);
      case 'GET_PROVIDER_STATUSES':
        return manager.getAllStatuses(msg.forceRefresh);
      case 'OPEN_PROVIDER_LOGIN':
        await manager.openLoginTab(msg.provider);
        return { ok: true };
      case 'GET_USAGE_STATS':
        return getUsageStats();
      case 'GET_HISTORY':
        return getHistory();
      case 'CLEAR_HISTORY':
        await clearHistory();
        return { ok: true };
      case 'CLEAR_CACHE':
        await manager.clearCache();
        return { ok: true };
      case 'TRANSLATE_BATCH':
        return manager.translateBatch(msg.payload);
      case 'OPEN_SIDE_PANEL': {
        const windowId = sender.tab?.windowId ?? (await chrome.windows.getCurrent()).id;
        if (windowId !== undefined) {
          await chrome.sidePanel?.open?.({ windowId });
        }
        return { ok: true };
      }
      default:
        return { ok: false };
    }
  })()
    .then(sendResponse)
    .catch((err: unknown) => {
      sendResponse({
        error: err instanceof Error ? err.message : String(err),
      });
    });

  return true;
});
