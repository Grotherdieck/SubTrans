import { useEffect, useState } from 'react';
import { Globe, PanelRight, Settings, RotateCcw } from 'lucide-react';
import { DEFAULT_SETTINGS, WEB_PROVIDERS, WEB_PROVIDER_LIST } from '../../shared/constants';
import { getMessages } from '../../shared/i18n';
import { sendRuntimeMessage } from '../../shared/messaging';
import type {
  PageDisplayMode,
  ProviderStatus,
  SubTransSettings,
  UsageStats,
  WebProviderId,
} from '../../shared/types';
import { AccountBar } from '../components/AccountBar';
import { BrandMark } from '../components/ProviderBadge';
import { TranslatorBox } from '../components/TranslatorBox';

export function PopupApp() {
  const [settings, setSettings] = useState<SubTransSettings>(DEFAULT_SETTINGS);
  const [statuses, setStatuses] = useState<ProviderStatus[]>([]);
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [pageActive, setPageActive] = useState(false);
  const [pageBusy, setPageBusy] = useState(false);

  const t = getMessages(settings.uiLanguage);

  const applyTheme = (theme: SubTransSettings['theme']) => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
  };

  const loadAll = async (forceRefresh = false) => {
    const [s, st, u] = await Promise.all([
      sendRuntimeMessage<SubTransSettings>({ type: 'GET_SETTINGS' }),
      sendRuntimeMessage<ProviderStatus[]>({ type: 'GET_PROVIDER_STATUSES', forceRefresh }),
      sendRuntimeMessage<UsageStats>({ type: 'GET_USAGE_STATS' }),
    ]);
    if (s) {
      setSettings(s);
      applyTheme(s.theme);
    }
    if (Array.isArray(st)) setStatuses(st);
    if (u) setUsage(u);

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        const pageState = (await chrome.tabs.sendMessage(tab.id, {
          type: 'GET_PAGE_STATE',
        })) as { active?: boolean };
        setPageActive(Boolean(pageState?.active));
      }
    } catch {
      // Ignore chrome:// pages
    }
  };

  useEffect(() => {
    loadAll(false).catch(() => {});
  }, []);

  const updateSettings = async (patch: Partial<SubTransSettings>) => {
    const next = await sendRuntimeMessage<SubTransSettings>({
      type: 'SAVE_SETTINGS',
      settings: patch,
    });
    if (next) {
      setSettings(next);
      applyTheme(next.theme);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const st = await sendRuntimeMessage<ProviderStatus[]>({
        type: 'GET_PROVIDER_STATUSES',
        forceRefresh: true,
      });
      if (Array.isArray(st)) setStatuses(st);
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogin = async (provider: WebProviderId) => {
    await sendRuntimeMessage({ type: 'OPEN_PROVIDER_LOGIN', provider });
  };

  const handleTogglePage = async () => {
    setPageBusy(true);
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) return;
      let state: { active?: boolean } | undefined;
      try {
        state = (await chrome.tabs.sendMessage(tab.id, {
          type: 'TOGGLE_PAGE_TRANSLATE',
        })) as { active?: boolean };
      } catch {
        // Auto-inject content script into tabs that were already open before install/reload
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
        await new Promise((r) => setTimeout(r, 120));
        state = (await chrome.tabs.sendMessage(tab.id, {
          type: 'TOGGLE_PAGE_TRANSLATE',
        })) as { active?: boolean };
      }
      setPageActive(Boolean(state?.active));
    } catch {
      // ignore unsupported pages
    } finally {
      setPageBusy(false);
    }
  };

  const handleOpenSidePanel = async () => {
    await sendRuntimeMessage({ type: 'OPEN_SIDE_PANEL' });
    window.close();
  };

  const totalRequests = usage
    ? WEB_PROVIDER_LIST.reduce((acc, id) => acc + (usage[id]?.requests ?? 0), 0)
    : 0;
  const totalChars = usage
    ? WEB_PROVIDER_LIST.reduce((acc, id) => acc + (usage[id]?.characters ?? 0), 0)
    : 0;

  return (
    <div className="st-popup">
      <header className="st-topbar">
        <div className="st-brand">
          <BrandMark />
          <div>
            <div className="st-brand-title">{t.appName}</div>
          </div>
        </div>
        <div className="st-row" style={{ gap: 2 }}>
          <button
            className="st-btn st-btn-ghost"
            onClick={handleOpenSidePanel}
            title={t.sidePanel}
          >
            <PanelRight size={15} />
          </button>
          <button
            className="st-btn st-btn-ghost"
            onClick={() => chrome.runtime.openOptionsPage()}
            title={t.settings}
          >
            <Settings size={15} />
          </button>
        </div>
      </header>

      <main className="st-section st-stack" style={{ gap: 14, flex: 1 }}>
        {/* Immersive Page Translation Card */}
        <div className="st-card st-stack" style={{ gap: 10 }}>
          <div className="st-between">
            <button
              className={`st-btn ${pageActive ? '' : 'st-btn-primary'}`}
              style={{ flex: 1 }}
              onClick={handleTogglePage}
              disabled={pageBusy}
            >
              {pageActive ? <RotateCcw size={14} /> : <Globe size={14} />}
              <span>{pageActive ? t.restorePage : t.translatePage}</span>
            </button>
          </div>

          <div className="st-between">
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {WEB_PROVIDERS[settings.activeProvider === 'custom' ? 'chatgpt' : settings.activeProvider].tagline}
            </span>
            <div className="st-segmented">
              {(['bilingual', 'replace'] as PageDisplayMode[]).map((mode) => (
                <button
                  key={mode}
                  className="st-seg-btn"
                  style={{ fontSize: 11, padding: '3px 8px' }}
                  data-active={String(settings.pageDisplayMode === mode)}
                  onClick={() => updateSettings({ pageDisplayMode: mode })}
                >
                  {mode === 'bilingual' ? t.bilingual : t.replace}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* AI Subscriptions Selector */}
        <AccountBar
          activeProvider={settings.activeProvider}
          statuses={statuses}
          refreshing={refreshing}
          t={t}
          onSelect={(id) => updateSettings({ activeProvider: id })}
          onLogin={handleLogin}
          onRefresh={handleRefresh}
        />

        {/* Quick Instant Translator */}
        <TranslatorBox
          settings={settings}
          t={t}
          compact
          onUpdateSettings={updateSettings}
          onLogin={handleLogin}
          onDone={() => {
            sendRuntimeMessage<UsageStats>({ type: 'GET_USAGE_STATS' })
              .then((u) => u && setUsage(u))
              .catch(() => {});
          }}
        />
      </main>

      <footer
        className="st-between"
        style={{
          padding: '9px 14px',
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-subtle)',
          fontSize: 11,
          color: 'var(--text-muted)',
        }}
      >
        <span>{t.todayUsage}</span>
        <span>
          {totalRequests} {t.requests} · {totalChars >= 1000 ? `${(totalChars / 1000).toFixed(1)}k` : totalChars} {t.chars}
        </span>
      </footer>
    </div>
  );
}
