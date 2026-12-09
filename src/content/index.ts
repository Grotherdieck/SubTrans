import type { RuntimeMessage } from '../shared/types';
import { PageTranslator } from './page-translator';
import { SelectionPopover } from './selection-popover';
import { SHADOW_POPOVER_CSS } from './styles';

function initSubTransContent(): void {
  const existing = document.getElementById('subtrans-shadow-host');
  const runtimeToken = `${chrome.runtime.id}-${Date.now()}`;
  if (existing) {
    // If a live instance from the same extension session already exists, skip duplicate mount
    if (existing.dataset.subtransInstance === 'active' && (window as unknown as Record<string, unknown>).__subtransActiveRuntime === chrome.runtime.id) {
      return;
    }
    // Otherwise clean up the orphaned Shadow DOM host left by an older reloaded extension version
    existing.remove();
  }
  (window as unknown as Record<string, unknown>).__subtransActiveRuntime = chrome.runtime.id;

  const host = document.createElement('div');
  host.id = 'subtrans-shadow-host';
  host.dataset.subtransInstance = 'active';
  host.dataset.subtransToken = runtimeToken;
  host.style.position = 'fixed';
  host.style.zIndex = '2147483647';
  host.style.top = '0';
  host.style.left = '0';
  host.style.width = '0';
  host.style.height = '0';

  const applySystemTheme = () => {
    const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    host.setAttribute('data-theme', dark ? 'dark' : 'light');
  };
  applySystemTheme();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', applySystemTheme);

  const shadowRoot = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = SHADOW_POPOVER_CSS;
  shadowRoot.appendChild(style);
  document.documentElement.appendChild(host);

  const popover = new SelectionPopover(shadowRoot);
  const pageTranslator = new PageTranslator(shadowRoot);

  chrome.runtime.onMessage.addListener((msg: RuntimeMessage, _sender, sendResponse) => {
    if (msg.type === 'TOGGLE_PAGE_TRANSLATE') {
      pageTranslator.toggle().then(sendResponse);
      return true;
    }
    if (msg.type === 'GET_PAGE_STATE') {
      sendResponse(pageTranslator.getState());
      return false;
    }
    if (msg.type === 'TRANSLATE_SELECTION') {
      popover.translateCurrentSelection(msg.text).then(() => sendResponse({ ok: true }));
      return true;
    }
    return false;
  });
}

initSubTransContent();
