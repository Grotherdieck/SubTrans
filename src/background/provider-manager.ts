import { WEB_PROVIDERS, WEB_PROVIDER_LIST } from '../shared/constants';
import { TranslationCache } from '../shared/cache';
import {
  buildBatchTranslationPrompt,
  buildSingleTranslationPrompt,
  parseBatchTranslationOutput,
  resolveEffectiveTargetLanguage,
  stripModelBoilerplate,
} from '../shared/prompt';
import {
  appendHistory,
  clearPersistedCache,
  getSettings,
  loadPersistedCache,
  recordUsage,
  savePersistedCache,
} from '../shared/storage';
import type {
  BatchTranslationRequest,
  BridgeAuthResult,
  ProviderId,
  ProviderStatus,
  StreamEvent,
  SubTransSettings,
  TranslationRequest,
  WebProviderId,
} from '../shared/types';
import { streamClaudeDirect } from './claude-direct';
import { streamGeminiDirect } from './gemini-direct';
import { streamOpenAICompatible } from './openai-compat';

export function buildFallbackChain(
  primary: ProviderId,
  settings: SubTransSettings,
): ProviderId[] {
  if (!settings.autoFallback) {
    return [primary];
  }
  const chain: ProviderId[] = [primary];
  for (const id of settings.fallbackOrder) {
    if (!chain.includes(id)) {
      chain.push(id);
    }
  }
  if (settings.customEndpoint.enabled && !chain.includes('custom')) {
    chain.push('custom');
  }
  return chain;
}

class AsyncQueue {
  private tail: Promise<void> = Promise.resolve();

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task, task);
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

export class ProviderManager {
  private readonly cache = new TranslationCache();
  private cacheHydrated = false;
  private readonly queues: Record<ProviderId, AsyncQueue> = {
    chatgpt: new AsyncQueue(),
    claude: new AsyncQueue(),
    gemini: new AsyncQueue(),
    custom: new AsyncQueue(),
  };
  private readonly managedTabIds = new Map<WebProviderId, number>();
  private readonly statuses = new Map<WebProviderId, ProviderStatus>();

  constructor() {
    for (const id of WEB_PROVIDER_LIST) {
      this.statuses.set(id, {
        id,
        state: 'unknown',
        lastCheckedAt: 0,
      });
    }

    if (typeof chrome !== 'undefined' && chrome.tabs?.onRemoved) {
      chrome.tabs.onRemoved.addListener((tabId) => {
        for (const [provider, id] of this.managedTabIds.entries()) {
          if (id === tabId) {
            this.managedTabIds.delete(provider);
          }
        }
      });
    }
  }

  private async ensureCacheHydrated(): Promise<void> {
    if (this.cacheHydrated) return;
    this.cacheHydrated = true;
    try {
      const entries = await loadPersistedCache();
      this.cache.hydrate(entries);
    } catch {
      // ignore storage errors
    }
  }

  async clearCache(): Promise<void> {
    this.cache.clear();
    await clearPersistedCache();
  }

  /**
   * Finds an existing tab for the provider or opens a quiet background tab without stealing focus.
   */
  private async ensureProviderTab(provider: WebProviderId): Promise<number> {
    const meta = WEB_PROVIDERS[provider];

    // 1. Check our tracked managed tab
    const existingManaged = this.managedTabIds.get(provider);
    if (existingManaged !== undefined) {
      try {
        const tab = await chrome.tabs.get(existingManaged);
        if (tab?.id && tab.url?.startsWith(meta.loginUrl.slice(0, 18))) {
          if (tab.discarded) {
            await chrome.tabs.reload(tab.id);
            await this.waitForTabComplete(tab.id, 20000);
          }
          await this.waitForBridgeReady(tab.id, provider);
          return tab.id;
        }
      } catch {
        this.managedTabIds.delete(provider);
      }
    }

    // 2. Reuse an existing SubTrans worker tab (for ChatGPT, only reuse temporary-chat tabs so we never hijack user's own Thinking chats)
    const matchingTabs = await chrome.tabs.query({ url: meta.originPattern });
    const reusable = matchingTabs.find((t) => {
      if (t.id === undefined) return false;
      if (provider === 'chatgpt') {
        return Boolean(t.url?.includes('temporary-chat=true'));
      }
      return true;
    });
    if (reusable?.id !== undefined) {
      this.managedTabIds.set(provider, reusable.id);
      if (reusable.discarded) {
        await chrome.tabs.reload(reusable.id);
        await this.waitForTabComplete(reusable.id, 20000);
      }
      await this.waitForBridgeReady(reusable.id, provider);
      return reusable.id;
    }

    // 3. Open a quiet, pinned background tab (active: false, pinned: true -> tiny icon, never pops a window or steals focus)
    const created = await chrome.tabs.create({
      url: meta.url,
      active: false,
      pinned: true,
    });
    if (!created.id) {
      throw new Error(`Unable to open background tab for ${meta.name}.`);
    }
    this.managedTabIds.set(provider, created.id);
    await this.waitForTabComplete(created.id, 20000);
    await this.waitForBridgeReady(created.id, provider);
    return created.id;
  }

  private waitForTabComplete(tabId: number, timeoutMs = 20000): Promise<void> {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        chrome.tabs.onUpdated.removeListener(onUpdated);
        clearTimeout(timer);
        resolve();
      };

      const onUpdated = (updatedId: number, info: chrome.tabs.TabChangeInfo) => {
        if (updatedId === tabId && info.status === 'complete') {
          done();
        }
      };

      chrome.tabs.onUpdated.addListener(onUpdated);
      const timer = setTimeout(done, timeoutMs);

      chrome.tabs
        .get(tabId)
        .then((tab) => {
          if (tab.status === 'complete') done();
        })
        .catch(done);
    });
  }

  private async waitForBridgeReady(tabId: number, provider: WebProviderId): Promise<void> {
    const deadline = Date.now() + 15000;
    let injectAttempts = 0;

    while (Date.now() < deadline) {
      try {
        const res = await chrome.tabs.sendMessage(tabId, { type: 'BRIDGE_PING' });
        if (res?.ok) return;
      } catch {
        if (injectAttempts < 3) {
          injectAttempts += 1;
          try {
            await chrome.scripting.executeScript({
              target: { tabId },
              files: [`providers/${provider}-bridge.js`],
            });
          } catch {
            // ignore if tab is still loading
          }
        }
      }
      await new Promise((r) => setTimeout(r, 350));
    }

    throw new Error(`NETWORK: ${WEB_PROVIDERS[provider].name} background tab did not become ready. Please try again.`);
  }

  async openLoginTab(provider: WebProviderId): Promise<void> {
    const meta = WEB_PROVIDERS[provider];
    const existing = await chrome.tabs.query({ url: meta.originPattern });
    if (existing[0]?.id !== undefined) {
      await chrome.tabs.update(existing[0].id, { active: true });
      if (existing[0].windowId !== undefined) {
        await chrome.windows.update(existing[0].windowId, { focused: true });
      }
      return;
    }
    const created = await chrome.tabs.create({ url: meta.loginUrl, active: true });
    if (created.id) {
      this.managedTabIds.set(provider, created.id);
    }
  }

  /**
   * Lightweight cookie-based session probe without opening background tabs.
   */
  private async probeSessionLight(provider: WebProviderId): Promise<BridgeAuthResult | null> {
    try {
      if (provider === 'chatgpt') {
        const res = await fetch('https://chatgpt.com/api/auth/session', {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) return { loggedIn: false, reason: `HTTP ${res.status}` };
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
        return { loggedIn: false, reason: 'Not signed in' };
      }

      if (provider === 'claude') {
        const res = await fetch('https://claude.ai/api/organizations', {
          credentials: 'include',
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          return { loggedIn: false, reason: 'Not signed in' };
        }
        if (res.ok) {
          const orgs = (await res.json()) as { uuid?: string; name?: string }[];
          if (Array.isArray(orgs) && orgs.length > 0 && orgs[0]?.uuid) {
            return { loggedIn: true, accountLabel: orgs[0].name || 'Claude' };
          }
          return { loggedIn: false, reason: 'No organization' };
        }
        return null;
      }

      if (provider === 'gemini') {
        const res = await fetch('https://gemini.google.com/app', {
          credentials: 'include',
          redirect: 'follow',
          cache: 'no-store',
        });
        if (res.url.includes('accounts.google.com')) {
          return { loggedIn: false, reason: 'Google sign-in required' };
        }
        if (res.ok) {
          const html = await res.text();
          // Signed-in Gemini pages include SNlM0e session token
          if (html.includes('SNlM0e')) {
            return { loggedIn: true, accountLabel: 'Gemini' };
          }
          return { loggedIn: false, reason: 'Not signed in' };
        }
        return null;
      }
    } catch {
      return null;
    }
    return null;
  }

  async checkProviderStatus(
    provider: WebProviderId,
    forceRefresh = false,
  ): Promise<ProviderStatus> {
    const cached = this.statuses.get(provider);
    if (!forceRefresh && cached && cached.state !== 'unknown' && Date.now() - cached.lastCheckedAt < 15_000) {
      return cached;
    }

    const meta = WEB_PROVIDERS[provider];
    const matching = await chrome.tabs.query({ url: meta.originPattern });
    const tabId = matching[0]?.id ?? this.managedTabIds.get(provider);

    // If no tab is open yet, run a lightweight session probe (never opens tabs unexpectedly)
    if (tabId === undefined) {
      const probed = await this.probeSessionLight(provider);
      if (probed) {
        const next: ProviderStatus = {
          id: provider,
          state: probed.loggedIn ? 'connected' : 'login_required',
          accountLabel: probed.accountLabel,
          errorMessage: probed.loggedIn ? undefined : probed.reason,
          lastCheckedAt: Date.now(),
        };
        this.statuses.set(provider, next);
        return next;
      }
      if (!forceRefresh) {
        const next: ProviderStatus = {
          id: provider,
          state: cached?.state ?? 'login_required',
          accountLabel: cached?.accountLabel,
          lastCheckedAt: Date.now(),
        };
        this.statuses.set(provider, next);
        return next;
      }
    }

    try {
      const resolvedTabId = tabId ?? (await this.ensureProviderTab(provider));
      const auth = (await chrome.tabs.sendMessage(resolvedTabId, {
        type: 'BRIDGE_CHECK_AUTH',
      })) as BridgeAuthResult;

      const status: ProviderStatus = {
        id: provider,
        state: auth?.loggedIn ? 'connected' : 'login_required',
        accountLabel: auth?.accountLabel,
        errorMessage: auth?.loggedIn ? undefined : auth?.reason,
        lastCheckedAt: Date.now(),
      };
      this.statuses.set(provider, status);
      return status;
    } catch (err) {
      const probed = await this.probeSessionLight(provider);
      if (probed) {
        const status: ProviderStatus = {
          id: provider,
          state: probed.loggedIn ? 'connected' : 'login_required',
          accountLabel: probed.accountLabel,
          errorMessage: probed.loggedIn ? undefined : probed.reason,
          lastCheckedAt: Date.now(),
        };
        this.statuses.set(provider, status);
        return status;
      }
      const status: ProviderStatus = {
        id: provider,
        state: 'login_required',
        errorMessage: err instanceof Error ? err.message : 'Unable to reach provider',
        lastCheckedAt: Date.now(),
      };
      this.statuses.set(provider, status);
      return status;
    }
  }

  async getAllStatuses(forceRefresh = false): Promise<ProviderStatus[]> {
    return Promise.all(
      WEB_PROVIDER_LIST.map((id) => this.checkProviderStatus(id, forceRefresh)),
    );
  }

  private async runOnSingleProvider(
    provider: ProviderId,
    requestId: string,
    prompt: string,
    settings: SubTransSettings,
    onChunk: (fullText: string) => void,
    signal: AbortSignal,
  ): Promise<string> {
    if (provider === 'custom') {
      return this.queues.custom.enqueue(() =>
        streamOpenAICompatible(settings.customEndpoint, prompt, onChunk, signal),
      );
    }

    // Zero-tab, zero-window direct web-session path for Claude & Gemini (falls back to bridge if needed)
    if (provider === 'claude' || provider === 'gemini') {
      return this.queues[provider].enqueue(async () => {
        if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
        try {
          const directResult =
            provider === 'claude'
              ? await streamClaudeDirect(prompt, onChunk, signal)
              : await streamGeminiDirect(prompt, onChunk, signal);
          const prev = this.statuses.get(provider);
          this.statuses.set(provider, {
            id: provider,
            state: 'connected',
            accountLabel: prev?.accountLabel,
            lastCheckedAt: Date.now(),
          });
          return directResult;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.startsWith('DIRECT_FALLBACK:')) {
            if (msg.startsWith('LOGIN_REQUIRED')) {
              this.statuses.set(provider, {
                id: provider,
                state: 'login_required',
                errorMessage: msg.replace(/^LOGIN_REQUIRED:\s*/, ''),
                lastCheckedAt: Date.now(),
              });
            }
            throw err;
          }
          // Fall through to tab bridge below if direct call was blocked
          return this.runViaTabBridge(provider, requestId, prompt, onChunk, signal);
        }
      });
    }

    return this.queues[provider].enqueue(() =>
      this.runViaTabBridge(provider, requestId, prompt, onChunk, signal),
    );
  }

  private async runViaTabBridge(
    provider: WebProviderId,
    requestId: string,
    prompt: string,
    onChunk: (fullText: string) => void,
    signal: AbortSignal,
  ): Promise<string> {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const prevStatus = this.statuses.get(provider);
    this.statuses.set(provider, {
      id: provider,
      state: 'busy',
      accountLabel: prevStatus?.accountLabel,
      lastCheckedAt: Date.now(),
    });

    const tabId = await this.ensureProviderTab(provider);

    return new Promise<string>((resolve, reject) => {
      const port = chrome.tabs.connect(tabId, {
        name: `subtrans-bridge-${provider}`,
      });
      let finished = false;

      const cleanup = () => {
        signal.removeEventListener('abort', onAbort);
        try {
          port.disconnect();
        } catch {
          // ignore
        }
      };

      const onAbort = () => {
        if (finished) return;
        finished = true;
        try {
          port.postMessage({ type: 'BRIDGE_ABORT', requestId });
        } catch {
          // ignore
        }
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };

      signal.addEventListener('abort', onAbort, { once: true });

      port.onMessage.addListener((event: StreamEvent) => {
        if (finished) return;
        if (event.type === 'chunk') {
          onChunk(event.fullText);
        } else if (event.type === 'done') {
          finished = true;
          this.statuses.set(provider, {
            id: provider,
            state: 'connected',
            accountLabel: prevStatus?.accountLabel,
            lastCheckedAt: Date.now(),
          });
          cleanup();
          resolve(event.fullText);
        } else if (event.type === 'error') {
          finished = true;
          if (event.code === 'LOGIN_REQUIRED') {
            this.statuses.set(provider, {
              id: provider,
              state: 'login_required',
              errorMessage: event.message,
              lastCheckedAt: Date.now(),
            });
          } else {
            this.statuses.set(provider, {
              id: provider,
              state: prevStatus?.state === 'connected' ? 'connected' : 'error',
              accountLabel: prevStatus?.accountLabel,
              errorMessage: event.message,
              lastCheckedAt: Date.now(),
            });
          }
          cleanup();
          const err = new Error(`${event.code}: ${event.message}`);
          reject(err);
        }
      });

      port.onDisconnect.addListener(() => {
        if (!finished) {
          finished = true;
          cleanup();
          reject(new Error('NETWORK: Provider tab closed or reloaded during translation.'));
        }
      });

      port.postMessage({
        type: 'BRIDGE_TRANSLATE',
        requestId,
        prompt,
      });
    });
  }

  /**
   * Streams a single translation request with caching, usage tracking, history, and auto-fallback.
   */
  async streamTranslate(
    request: TranslationRequest,
    emit: (event: StreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    await this.ensureCacheHydrated();
    const settings = await getSettings();
    const primaryProvider = request.provider ?? settings.activeProvider;
    const effectiveTarget = resolveEffectiveTargetLanguage(
      request.text,
      request.targetLanguage || settings.targetLanguage,
      settings.secondaryLanguage,
    );

    const cacheKey = TranslationCache.makeKey({
      text: request.text,
      targetLanguage: effectiveTarget,
      style: request.style,
      provider: primaryProvider,
    });

    const cached = this.cache.get(cacheKey);
    if (cached) {
      emit({
        type: 'done',
        requestId: request.requestId,
        provider: primaryProvider,
        fullText: cached,
        fromCache: true,
      });
      return;
    }

    const prompt = buildSingleTranslationPrompt({
      text: request.text,
      targetLanguage: effectiveTarget,
      style: request.style,
      context: request.context,
    });

    const chain = request.provider
      ? [request.provider]
      : buildFallbackChain(primaryProvider, settings);

    let lastError: Error | null = null;

    for (const provider of chain) {
      if (signal.aborted) {
        emit({
          type: 'error',
          requestId: request.requestId,
          provider,
          code: 'CANCELLED',
          message: 'Translation cancelled.',
        });
        return;
      }

      try {
        const raw = await this.runOnSingleProvider(
          provider,
          request.requestId,
          prompt,
          settings,
          (partial) => {
            emit({
              type: 'chunk',
              requestId: request.requestId,
              provider,
              fullText: stripModelBoilerplate(partial),
            });
          },
          signal,
        );

        const cleaned = stripModelBoilerplate(raw);
        this.cache.set(
          TranslationCache.makeKey({
            text: request.text,
            targetLanguage: effectiveTarget,
            style: request.style,
            provider,
          }),
          cleaned,
        );
        savePersistedCache(this.cache.serialize()).catch(() => {});
        recordUsage(provider, request.text.length).catch(() => {});
        appendHistory({
          sourceText: request.text.trim(),
          translatedText: cleaned,
          targetLanguage: effectiveTarget,
          provider,
          style: request.style,
        }).catch(() => {});

        emit({
          type: 'done',
          requestId: request.requestId,
          provider,
          fullText: cleaned,
          fallbackFrom: provider !== primaryProvider ? primaryProvider : undefined,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          emit({
            type: 'error',
            requestId: request.requestId,
            provider,
            code: 'CANCELLED',
            message: 'Translation cancelled.',
          });
          return;
        }
        lastError = err instanceof Error ? err : new Error(String(err));
        const shouldFallback =
          lastError.message.startsWith('LOGIN_REQUIRED') ||
          lastError.message.startsWith('RATE_LIMITED');
        if (!shouldFallback) {
          break;
        }
      }
    }

    const msg = lastError?.message ?? 'Translation failed.';
    const code = msg.startsWith('LOGIN_REQUIRED')
      ? 'LOGIN_REQUIRED'
      : msg.startsWith('RATE_LIMITED')
        ? 'RATE_LIMITED'
        : msg.startsWith('TIMEOUT')
          ? 'TIMEOUT'
          : 'UNKNOWN';

    emit({
      type: 'error',
      requestId: request.requestId,
      provider: primaryProvider,
      code,
      message: msg.replace(/^(LOGIN_REQUIRED|RATE_LIMITED|TIMEOUT|NETWORK):\s*/, ''),
    });
  }

  /**
   * Translates a batch of webpage paragraphs in a single AI turn to preserve user quota.
   */
  async translateBatch(
    request: BatchTranslationRequest,
  ): Promise<{ translations: Record<string, string>; provider: ProviderId; error?: string; code?: string }> {
    await this.ensureCacheHydrated();
    const settings = await getSettings();
    const primaryProvider = request.provider ?? settings.activeProvider;
    const translations: Record<string, string> = {};
    const uncached: { id: string; text: string }[] = [];

    for (const item of request.items) {
      const key = TranslationCache.makeKey({
        text: item.text,
        targetLanguage: request.targetLanguage,
        style: request.style,
        provider: primaryProvider,
      });
      const hit = this.cache.get(key);
      if (hit) {
        translations[item.id] = hit;
      } else {
        uncached.push(item);
      }
    }

    if (uncached.length === 0) {
      return { translations, provider: primaryProvider };
    }

    const prompt = buildBatchTranslationPrompt({
      items: uncached,
      targetLanguage: request.targetLanguage,
      style: request.style,
    });

    const chain = buildFallbackChain(primaryProvider, settings);
    const controller = new AbortController();
    let lastError: Error | null = null;

    for (const provider of chain) {
      try {
        const raw = await this.runOnSingleProvider(
          provider,
          request.requestId,
          prompt,
          settings,
          () => {},
          controller.signal,
        );

        const parsed = parseBatchTranslationOutput(raw, uncached);
        let totalChars = 0;
        for (const item of uncached) {
          const translated = parsed.get(item.id);
          if (translated) {
            translations[item.id] = translated;
            totalChars += item.text.length;
            this.cache.set(
              TranslationCache.makeKey({
                text: item.text,
                targetLanguage: request.targetLanguage,
                style: request.style,
                provider,
              }),
              translated,
            );
          }
        }

        if (totalChars > 0) {
          savePersistedCache(this.cache.serialize()).catch(() => {});
          recordUsage(provider, totalChars).catch(() => {});
        }

        return { translations, provider };
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        const shouldFallback =
          lastError.message.startsWith('LOGIN_REQUIRED') ||
          lastError.message.startsWith('RATE_LIMITED');
        if (!shouldFallback) break;
      }
    }

    const msg = lastError?.message ?? 'Batch translation failed.';
    const code = msg.startsWith('LOGIN_REQUIRED')
      ? 'LOGIN_REQUIRED'
      : msg.startsWith('RATE_LIMITED')
        ? 'RATE_LIMITED'
        : 'UNKNOWN';

    return {
      translations,
      provider: primaryProvider,
      error: msg.replace(/^(LOGIN_REQUIRED|RATE_LIMITED|TIMEOUT|NETWORK):\s*/, ''),
      code,
    };
  }
}
