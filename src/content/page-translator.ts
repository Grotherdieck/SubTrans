import { sendRuntimeMessage } from '../shared/messaging';
import type { PageDisplayMode, SubTransSettings, WebProviderId } from '../shared/types';
import { chunkBlocks, extractTranslatableBlocks, type TranslatableBlock } from './dom-extractor';
import { PAGE_INJECTED_CSS } from './styles';

interface TranslatedRecord {
  block: TranslatableBlock;
  originalHtml: string;
  translatedText?: string;
  injectedEl?: HTMLElement;
}

export interface PageTranslationState {
  active: boolean;
  mode: PageDisplayMode;
  total: number;
  done: number;
  error?: string;
}

export class PageTranslator {
  private active = false;
  private mode: PageDisplayMode = 'bilingual';
  private records = new Map<string, TranslatedRecord>();
  private pendingIds = new Set<string>();
  private observer: IntersectionObserver | null = null;
  private pillEl: HTMLElement | null = null;
  private shadowRoot: ShadowRoot;
  private runToken = 0;
  private totalCount = 0;
  private doneCount = 0;
  private inFlightBatches = 0;
  private lastError: string | undefined;
  private styleInjected = false;

  constructor(shadowRoot: ShadowRoot) {
    this.shadowRoot = shadowRoot;
  }

  getState(): PageTranslationState {
    return {
      active: this.active,
      mode: this.mode,
      total: this.totalCount,
      done: this.doneCount,
      error: this.lastError,
    };
  }

  private ensurePageStyle(): void {
    if (this.styleInjected) return;
    this.styleInjected = true;
    const style = document.createElement('style');
    style.id = 'subtrans-page-style';
    style.textContent = PAGE_INJECTED_CSS;
    document.head.appendChild(style);
  }

  async toggle(): Promise<PageTranslationState> {
    if (this.active) {
      this.restore();
      return this.getState();
    }
    await this.start();
    return this.getState();
  }

  async start(): Promise<void> {
    this.ensurePageStyle();
    let settings: SubTransSettings;
    try {
      settings = await sendRuntimeMessage<SubTransSettings>({ type: 'GET_SETTINGS' });
    } catch {
      this.active = false;
      return;
    }
    this.mode = settings.pageDisplayMode;
    this.active = true;
    this.lastError = undefined;
    this.runToken += 1;
    const currentRun = this.runToken;

    const blocks = extractTranslatableBlocks(document.body, settings.targetLanguage);
    this.totalCount = blocks.length;
    this.doneCount = 0;
    this.records.clear();
    this.pendingIds.clear();

    if (blocks.length === 0) {
      this.active = false;
      this.showEmptyNotice();
      return;
    }

    for (const block of blocks) {
      block.element.dataset.subtransProcessed = 'true';
      this.records.set(block.id, {
        block,
        originalHtml: block.element.innerHTML,
      });
    }

    this.renderPill();

    // Prioritize visible blocks using IntersectionObserver
    const visibleQueue: TranslatableBlock[] = [];
    let flushTimer: number | null = null;

    const flushVisible = () => {
      flushTimer = null;
      if (!this.active || currentRun !== this.runToken) return;
      const toTranslate = visibleQueue.splice(0, visibleQueue.length);
      if (toTranslate.length === 0) return;
      this.processBatches(toTranslate, settings, currentRun).catch(() => {});
    };

    this.observer = new IntersectionObserver(
      (entries) => {
        if (!this.active || currentRun !== this.runToken) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          const id = el.dataset.subtransId;
          if (!id || this.pendingIds.has(id)) continue;
          const rec = this.records.get(id);
          if (!rec || rec.translatedText) continue;

          this.pendingIds.add(id);
          this.observer?.unobserve(el);
          visibleQueue.push(rec.block);
        }

        if (visibleQueue.length > 0 && flushTimer === null) {
          flushTimer = window.setTimeout(flushVisible, 180);
        }
      },
      { rootMargin: '260px 0px' },
    );

    for (const block of blocks) {
      block.element.dataset.subtransId = block.id;
      this.observer.observe(block.element);
    }
  }

  private async processBatches(
    blocks: TranslatableBlock[],
    settings: SubTransSettings,
    runToken: number,
  ): Promise<void> {
    const batches = chunkBlocks(blocks, 12, 2200);

    for (const batch of batches) {
      if (!this.active || runToken !== this.runToken) return;

      this.inFlightBatches += 1;
      this.renderPill();

      // Show subtle loading placeholder for bilingual mode
      for (const blk of batch) {
        const rec = this.records.get(blk.id);
        if (rec && this.mode === 'bilingual' && !rec.injectedEl) {
          const placeholder = document.createElement('span');
          placeholder.className = 'subtrans-bilingual-block subtrans-injected';
          placeholder.dataset.loading = 'true';
          placeholder.textContent = '···';
          this.mountInjectedBlock(blk.element, placeholder);
          rec.injectedEl = placeholder;
        }
      }

      let res: {
        translations: Record<string, string>;
        provider: string;
        error?: string;
        code?: string;
      };
      try {
        res = await sendRuntimeMessage({
          type: 'TRANSLATE_BATCH',
          payload: {
            requestId: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            items: batch.map((b) => ({ id: b.id, text: b.text })),
            targetLanguage: settings.targetLanguage,
            style: settings.style,
          },
        });
      } catch (err) {
        res = {
          translations: {},
          provider: settings.activeProvider,
          error: err instanceof Error ? err.message : 'Extension context reloaded',
        };
      } finally {
        this.inFlightBatches = Math.max(0, this.inFlightBatches - 1);
      }

      if (!this.active || runToken !== this.runToken) return;

      if (res?.error && Object.keys(res.translations || {}).length === 0) {
        this.lastError = res.error;
        for (const blk of batch) {
          const rec = this.records.get(blk.id);
          if (rec?.injectedEl?.dataset.loading === 'true') {
            rec.injectedEl.remove();
            rec.injectedEl = undefined;
          }
        }
        this.renderPill(res.code === 'LOGIN_REQUIRED' ? (settings.activeProvider as WebProviderId) : undefined);
        return;
      }

      for (const blk of batch) {
        const rec = this.records.get(blk.id);
        if (!rec) continue;
        const translated = res?.translations?.[blk.id];
        if (translated) {
          rec.translatedText = translated;
          this.applyRecordDisplay(rec);
          this.doneCount += 1;
        } else if (rec.injectedEl?.dataset.loading === 'true') {
          rec.injectedEl.remove();
          rec.injectedEl = undefined;
        }
      }

      this.renderPill();
    }
  }

  private mountInjectedBlock(target: HTMLElement, block: HTMLElement): void {
    // For inline links/spans (common in SPA commit lists), place translation cleanly after the element
    if (target.tagName === 'A' || target.tagName === 'SPAN') {
      target.insertAdjacentElement('afterend', block);
    } else {
      target.appendChild(block);
    }
  }

  private showEmptyNotice(): void {
    const notice = document.createElement('div');
    notice.className = 'st-page-pill';
    notice.innerHTML = `<span class="st-trigger-dot"></span><span>SubTrans · No foreign text found on this page</span>`;
    this.shadowRoot.appendChild(notice);
    window.setTimeout(() => notice.remove(), 3000);
  }

  private applyRecordDisplay(rec: TranslatedRecord): void {
    if (!rec.translatedText) return;

    if (this.mode === 'bilingual') {
      if (!rec.injectedEl) {
        const el = document.createElement('span');
        el.className = 'subtrans-bilingual-block subtrans-injected';
        this.mountInjectedBlock(rec.block.element, el);
        rec.injectedEl = el;
      }
      delete rec.injectedEl.dataset.loading;
      rec.injectedEl.textContent = rec.translatedText;
    } else {
      if (rec.injectedEl) {
        rec.injectedEl.remove();
        rec.injectedEl = undefined;
      }
      rec.block.element.textContent = rec.translatedText;
    }
  }

  setDisplayMode(mode: PageDisplayMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    for (const rec of this.records.values()) {
      if (!rec.translatedText) continue;
      if (mode === 'bilingual') {
        rec.block.element.innerHTML = rec.originalHtml;
        rec.injectedEl = undefined;
        this.applyRecordDisplay(rec);
      } else {
        this.applyRecordDisplay(rec);
      }
    }
    this.renderPill();
  }

  restore(): void {
    this.runToken += 1;
    this.active = false;
    this.lastError = undefined;
    this.observer?.disconnect();
    this.observer = null;

    for (const rec of this.records.values()) {
      if (rec.injectedEl) {
        rec.injectedEl.remove();
      }
      if (this.mode === 'replace') {
        rec.block.element.innerHTML = rec.originalHtml;
      }
      delete rec.block.element.dataset.subtransProcessed;
      delete rec.block.element.dataset.subtransId;
    }

    this.records.clear();
    this.pendingIds.clear();
    this.totalCount = 0;
    this.doneCount = 0;
    this.inFlightBatches = 0;
    this.pillEl?.remove();
    this.pillEl = null;
  }

  private renderPill(loginProvider?: WebProviderId): void {
    if (!this.active) {
      this.pillEl?.remove();
      this.pillEl = null;
      return;
    }

    if (!this.pillEl) {
      this.pillEl = document.createElement('div');
      this.pillEl.className = 'st-page-pill';
      this.shadowRoot.appendChild(this.pillEl);
    }

    const statusText = this.lastError
      ? `⚠ ${this.lastError.slice(0, 42)}`
      : this.inFlightBatches > 0
        ? `SubTrans · Translating ${this.doneCount}/${this.totalCount}…`
        : this.doneCount < this.totalCount
          ? `SubTrans · ${this.doneCount}/${this.totalCount} ✓`
          : `SubTrans · ${this.doneCount} ✓`;

    this.pillEl.innerHTML = '';

    const dot = document.createElement('span');
    dot.className = 'st-trigger-dot';
    this.pillEl.appendChild(dot);

    const label = document.createElement('span');
    label.textContent = statusText;
    this.pillEl.appendChild(label);

    if (loginProvider) {
      const loginBtn = document.createElement('button');
      loginBtn.className = 'st-page-pill-btn';
      loginBtn.textContent = 'Sign in';
      loginBtn.onclick = () => {
        sendRuntimeMessage({ type: 'OPEN_PROVIDER_LOGIN', provider: loginProvider }).catch(() => {});
      };
      this.pillEl.appendChild(loginBtn);
    } else {
      const modeBtn = document.createElement('button');
      modeBtn.className = 'st-page-pill-btn';
      modeBtn.textContent = this.mode === 'bilingual' ? 'Replace' : 'Bilingual';
      modeBtn.onclick = () => {
        this.setDisplayMode(this.mode === 'bilingual' ? 'replace' : 'bilingual');
      };
      this.pillEl.appendChild(modeBtn);
    }

    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'st-page-pill-btn';
    restoreBtn.textContent = 'Restore';
    restoreBtn.onclick = () => this.restore();
    this.pillEl.appendChild(restoreBtn);
  }
}
