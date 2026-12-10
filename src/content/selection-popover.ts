import { WEB_PROVIDERS, WEB_PROVIDER_LIST } from '../shared/constants';
import {
  isExtensionContextValid,
  sendRuntimeMessage,
  streamTranslation,
  type StreamHandle,
} from '../shared/messaging';
import type { ProviderId, SubTransSettings, WebProviderId } from '../shared/types';

export class SelectionPopover {
  private shadowRoot: ShadowRoot;
  private triggerEl: HTMLButtonElement | null = null;
  private cardEl: HTMLDivElement | null = null;
  private currentHandle: StreamHandle | null = null;
  private selectedText = '';
  private lastPosition = { x: 120, y: 120 };
  private settings: SubTransSettings | null = null;
  private disposed = false;

  constructor(shadowRoot: ShadowRoot) {
    this.shadowRoot = shadowRoot;
    this.bindEvents();
  }

  private async loadSettings(): Promise<SubTransSettings | null> {
    if (!isExtensionContextValid()) {
      this.dispose();
      return null;
    }
    try {
      this.settings = await sendRuntimeMessage<SubTransSettings>({ type: 'GET_SETTINGS' });
      return this.settings;
    } catch {
      if (!isExtensionContextValid()) {
        this.dispose();
      }
      return null;
    }
  }

  private getSelectedText(): string {
    const selText = window.getSelection()?.toString().trim() ?? '';
    if (selText) return selText;

    const active = document.activeElement;
    if (
      active instanceof HTMLTextAreaElement ||
      (active instanceof HTMLInputElement &&
        ['text', 'search', 'url', 'email', 'tel'].includes(active.type))
    ) {
      const start = active.selectionStart ?? 0;
      const end = active.selectionEnd ?? 0;
      if (end > start) {
        return active.value.slice(start, end).trim();
      }
    }
    return '';
  }

  private computeAnchorPosition(e?: MouseEvent): { x: number; y: number } {
    const sel = window.getSelection();
    const range = sel && sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    const rect = range?.getBoundingClientRect();

    let hasValidRect = Boolean(
      rect &&
        rect.width >= 2 &&
        rect.height >= 4 &&
        rect.right > 0 &&
        rect.bottom > 0 &&
        rect.left < window.innerWidth &&
        rect.top < window.innerHeight,
    );

    // Monaco / virtualized editors often keep a hidden proxy textarea far from the mouse.
    // If the DOM range rect is far from the user's mouseup point, trust the mouse coordinates!
    if (hasValidRect && rect && e) {
      const dx = Math.max(rect.left - e.clientX, 0, e.clientX - rect.right);
      const dy = Math.max(rect.top - e.clientY, 0, e.clientY - rect.bottom);
      if (Math.hypot(dx, dy) > 160) {
        hasValidRect = false;
      }
    }

    const rawX = hasValidRect && rect ? rect.right + 6 : e ? e.clientX + 8 : this.lastPosition.x;
    const rawY = hasValidRect && rect ? rect.bottom + 8 : e ? e.clientY + 12 : this.lastPosition.y;
    return {
      x: Math.min(window.innerWidth - 110, Math.max(12, rawX)),
      y: Math.min(window.innerHeight - 44, Math.max(12, rawY)),
    };
  }

  private readonly onMouseUp = (e: MouseEvent) => {
    if (this.disposed) return;
    if (!isExtensionContextValid()) {
      this.dispose();
      return;
    }
    const path = e.composedPath();
    if (path.some((node) => node instanceof HTMLElement && node.id === 'subtrans-shadow-host')) {
      return;
    }

    const clientX = e.clientX;
    const clientY = e.clientY;

    window.setTimeout(async () => {
      if (this.disposed || !isExtensionContextValid()) {
        this.dispose();
        return;
      }
      const text = this.getSelectedText();
      if (!text || text.length < 2) {
        this.hideTrigger();
        return;
      }

      const settings = await this.loadSettings();
      if (!settings || !settings.enableSelectionTrigger) return;

      const { x, y } = this.computeAnchorPosition({ clientX, clientY } as MouseEvent);
      this.selectedText = text;
      this.lastPosition = { x, y };
      this.showTrigger(x, y);
    }, 30);
  };

  private readonly onMouseDown = (e: MouseEvent) => {
    if (this.disposed) return;
    const path = e.composedPath();
    if (path.some((node) => node instanceof HTMLElement && node.id === 'subtrans-shadow-host')) {
      return;
    }
    this.hideTrigger();
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (this.disposed) return;
    if (e.key === 'Escape') {
      this.closeCard();
      this.hideTrigger();
    }
  };

  private bindEvents(): void {
    document.addEventListener('mouseup', this.onMouseUp, true);
    document.addEventListener('mousedown', this.onMouseDown, true);
    document.addEventListener('keydown', this.onKeyDown, true);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.hideTrigger();
    this.closeCard();
    document.removeEventListener('mouseup', this.onMouseUp, true);
    document.removeEventListener('mousedown', this.onMouseDown, true);
    document.removeEventListener('keydown', this.onKeyDown, true);
  }

  private showTrigger(x: number, y: number): void {
    this.hideTrigger();
    const btn = document.createElement('button');
    btn.className = 'st-trigger';
    btn.style.left = `${x}px`;
    btn.style.top = `${y}px`;
    btn.innerHTML = `<span class="st-trigger-dot"></span><span>SubTrans</span>`;
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      this.hideTrigger();
      this.openAndTranslate(this.selectedText, x, y);
    });
    this.triggerEl = btn;
    this.shadowRoot.appendChild(btn);
  }

  private hideTrigger(): void {
    this.triggerEl?.remove();
    this.triggerEl = null;
  }

  async translateCurrentSelection(explicitText?: string): Promise<void> {
    const text = (explicitText || this.getSelectedText()).trim();
    if (!text) return;
    const { x, y } = this.computeAnchorPosition();
    this.hideTrigger();
    await this.openAndTranslate(text, x, y);
  }

  closeCard(): void {
    this.currentHandle?.cancel();
    this.currentHandle = null;
    this.cardEl?.remove();
    this.cardEl = null;
  }

  private async openAndTranslate(
    text: string,
    x: number,
    y: number,
    overrideProvider?: ProviderId,
  ): Promise<void> {
    const settings = await this.loadSettings();
    if (!settings) return;
    const activeProvider = overrideProvider ?? settings.activeProvider;
    this.closeCard();

    const card = document.createElement('div');
    card.className = 'st-card';
    const cardWidth = 390;
    const clampedX = Math.min(window.innerWidth - cardWidth - 14, Math.max(12, x));
    const clampedY = Math.min(window.innerHeight - 300, Math.max(14, y));
    card.style.left = `${clampedX}px`;
    card.style.top = `${clampedY}px`;

    // Header
    const header = document.createElement('div');
    header.className = 'st-header';

    const brand = document.createElement('div');
    brand.className = 'st-brand';
    brand.innerHTML = `<span class="st-trigger-dot"></span><span>SubTrans</span>`;

    const providerBar = document.createElement('div');
    providerBar.className = 'st-providers';
    for (const id of WEB_PROVIDER_LIST) {
      const pill = document.createElement('button');
      pill.className = 'st-pill';
      pill.textContent = WEB_PROVIDERS[id].shortName;
      pill.dataset.active = String(activeProvider === id);
      pill.onclick = () => {
        this.openAndTranslate(text, clampedX, clampedY, id);
      };
      providerBar.appendChild(pill);
    }

    const closeBtn = document.createElement('button');
    closeBtn.className = 'st-icon-btn';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Close (Esc)';
    closeBtn.onclick = () => this.closeCard();

    header.append(brand, providerBar, closeBtn);
    this.enableDrag(card, header);

    // Body
    const body = document.createElement('div');
    body.className = 'st-body';

    const sourceBox = document.createElement('div');
    sourceBox.className = 'st-source';
    sourceBox.textContent = text;

    const resultBox = document.createElement('div');
    resultBox.className = 'st-result';
    resultBox.innerHTML = `<span class="st-cursor"></span>`;

    body.append(sourceBox, resultBox);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'st-footer';

    const meta = document.createElement('div');
    meta.className = 'st-meta';
    meta.textContent = `${activeProvider.toUpperCase()} · ${settings.style}`;

    const actions = document.createElement('div');
    actions.className = 'st-actions';

    let finalTranslation = '';

    const speakBtn = document.createElement('button');
    speakBtn.className = 'st-action-btn';
    speakBtn.textContent = 'Listen';
    speakBtn.onclick = () => {
      if (!finalTranslation || typeof speechSynthesis === 'undefined') return;
      speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(finalTranslation);
      speechSynthesis.speak(utter);
    };

    const copyBtn = document.createElement('button');
    copyBtn.className = 'st-action-btn';
    copyBtn.textContent = 'Copy';
    copyBtn.onclick = async () => {
      if (!finalTranslation) return;
      await navigator.clipboard.writeText(finalTranslation);
      copyBtn.textContent = 'Copied ✓';
      window.setTimeout(() => {
        copyBtn.textContent = 'Copy';
      }, 1400);
    };

    actions.append(speakBtn, copyBtn);
    footer.append(meta, actions);

    card.append(header, body, footer);
    this.cardEl = card;
    this.shadowRoot.appendChild(card);

    // Start streaming translation
    this.currentHandle = streamTranslation(
      {
        text,
        targetLanguage: settings.targetLanguage,
        style: settings.style,
        provider: overrideProvider,
        context: document.title,
      },
      (event) => {
        if (event.type === 'chunk') {
          finalTranslation = event.fullText;
          resultBox.textContent = event.fullText;
          const cursor = document.createElement('span');
          cursor.className = 'st-cursor';
          resultBox.appendChild(cursor);
          meta.textContent = `${event.provider.toUpperCase()} · streaming…`;
        } else if (event.type === 'done') {
          finalTranslation = event.fullText;
          resultBox.textContent = event.fullText;
          const suffix = event.fromCache
            ? 'cached'
            : event.fallbackFrom
              ? `switched from ${event.fallbackFrom}`
              : settings.style;
          meta.textContent = `${event.provider.toUpperCase()} · ${suffix}`;
        } else if (event.type === 'error') {
          resultBox.innerHTML = '';
          const errBox = document.createElement('div');
          errBox.className = 'st-error';
          const msgEl = document.createElement('div');
          msgEl.textContent = event.message;
          errBox.appendChild(msgEl);

          if (event.code === 'LOGIN_REQUIRED' && event.provider !== 'custom') {
            const loginBtn = document.createElement('button');
            loginBtn.className = 'st-btn-primary';
            loginBtn.textContent = `Sign in to ${WEB_PROVIDERS[event.provider as WebProviderId].name}`;
            loginBtn.onclick = () => {
              sendRuntimeMessage({
                type: 'OPEN_PROVIDER_LOGIN',
                provider: event.provider as WebProviderId,
              }).catch(() => {});
            };
            errBox.appendChild(loginBtn);
          }

          resultBox.appendChild(errBox);
          meta.textContent = `${event.provider.toUpperCase()} · error`;
        }
      },
    );
  }

  private enableDrag(card: HTMLElement, handle: HTMLElement): void {
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    handle.addEventListener('mousedown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      dragging = true;
      const rect = card.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
    });

    window.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      card.style.left = `${Math.max(8, Math.min(window.innerWidth - 100, e.clientX - offsetX))}px`;
      card.style.top = `${Math.max(8, Math.min(window.innerHeight - 60, e.clientY - offsetY))}px`;
    });

    window.addEventListener('mouseup', () => {
      dragging = false;
    });
  }
}
