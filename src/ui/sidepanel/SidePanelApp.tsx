import { useEffect, useRef, useState } from 'react';
import { Settings, Sparkles, Copy, Check, Trash2, ExternalLink } from 'lucide-react';
import { DEFAULT_SETTINGS, WEB_PROVIDERS, WEB_PROVIDER_LIST } from '../../shared/constants';
import { getMessages } from '../../shared/i18n';
import { sendRuntimeMessage, streamTranslation, type StreamHandle } from '../../shared/messaging';
import type {
  HistoryItem,
  ProviderStatus,
  SubTransSettings,
  WebProviderId,
} from '../../shared/types';
import { AccountBar } from '../components/AccountBar';
import { BrandMark, ProviderIcon } from '../components/ProviderBadge';
import { TranslatorBox } from '../components/TranslatorBox';

type SideTab = 'translator' | 'compare' | 'history';

interface CompareCell {
  text: string;
  loading: boolean;
  error?: string;
  code?: string;
}

export function SidePanelApp() {
  const [tab, setTab] = useState<SideTab>('translator');
  const [settings, setSettings] = useState<SubTransSettings>(DEFAULT_SETTINGS);
  const [statuses, setStatuses] = useState<ProviderStatus[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Compare state
  const [compareInput, setCompareInput] = useState('');
  const [compareResults, setCompareResults] = useState<Record<WebProviderId, CompareCell>>({
    chatgpt: { text: '', loading: false },
    claude: { text: '', loading: false },
    gemini: { text: '', loading: false },
  });
  const compareHandles = useRef<StreamHandle[]>([]);

  const t = getMessages(settings.uiLanguage);

  const applyTheme = (theme: SubTransSettings['theme']) => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
  };

  const loadData = async () => {
    const [s, st, h] = await Promise.all([
      sendRuntimeMessage<SubTransSettings>({ type: 'GET_SETTINGS' }),
      sendRuntimeMessage<ProviderStatus[]>({ type: 'GET_PROVIDER_STATUSES', forceRefresh: false }),
      sendRuntimeMessage<HistoryItem[]>({ type: 'GET_HISTORY' }),
    ]);
    if (s) {
      setSettings(s);
      applyTheme(s.theme);
    }
    if (Array.isArray(st)) setStatuses(st);
    if (Array.isArray(h)) setHistory(h);
  };

  useEffect(() => {
    loadData().catch(() => {});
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

  const handleLogin = (provider: WebProviderId) => {
    sendRuntimeMessage({ type: 'OPEN_PROVIDER_LOGIN', provider }).catch(() => {});
  };

  const runCompareAll = () => {
    const text = compareInput.trim();
    if (!text) return;

    compareHandles.current.forEach((h) => h.cancel());
    compareHandles.current = [];

    const initial: Record<WebProviderId, CompareCell> = {
      chatgpt: { text: '', loading: true },
      claude: { text: '', loading: true },
      gemini: { text: '', loading: true },
    };
    setCompareResults(initial);

    for (const provider of WEB_PROVIDER_LIST) {
      const handle = streamTranslation(
        {
          text,
          targetLanguage: settings.targetLanguage,
          style: settings.style,
          provider,
        },
        (event) => {
          setCompareResults((prev) => {
            if (event.type === 'chunk') {
              return { ...prev, [provider]: { text: event.fullText, loading: true } };
            }
            if (event.type === 'done') {
              return { ...prev, [provider]: { text: event.fullText, loading: false } };
            }
            return {
              ...prev,
              [provider]: { text: '', loading: false, error: event.message, code: event.code },
            };
          });
        },
      );
      compareHandles.current.push(handle);
    }
  };

  const copyText = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1300);
  };

  return (
    <div className="st-sidepanel">
      <header className="st-topbar">
        <div className="st-brand">
          <BrandMark />
          <span className="st-brand-title">{t.appName}</span>
        </div>
        <button
          className="st-btn st-btn-ghost"
          onClick={() => chrome.runtime.openOptionsPage()}
          title={t.settings}
        >
          <Settings size={15} />
        </button>
      </header>

      <div style={{ padding: '10px 14px 0' }}>
        <div className="st-segmented" style={{ width: '100%' }}>
          {(['translator', 'compare', 'history'] as SideTab[]).map((item) => (
            <button
              key={item}
              className="st-seg-btn"
              style={{ flex: 1 }}
              data-active={String(tab === item)}
              onClick={() => {
                setTab(item);
                if (item === 'history') {
                  sendRuntimeMessage<HistoryItem[]>({ type: 'GET_HISTORY' })
                    .then((h) => Array.isArray(h) && setHistory(h))
                    .catch(() => {});
                }
              }}
            >
              {item === 'translator' ? t.translator : item === 'compare' ? t.compare : t.history}
            </button>
          ))}
        </div>
      </div>

      <main className="st-section st-stack" style={{ gap: 14, flex: 1 }}>
        {tab === 'translator' && (
          <>
            <AccountBar
              activeProvider={settings.activeProvider}
              statuses={statuses}
              refreshing={refreshing}
              t={t}
              onSelect={(id) => updateSettings({ activeProvider: id })}
              onLogin={handleLogin}
              onRefresh={handleRefresh}
            />
            <TranslatorBox
              settings={settings}
              t={t}
              onUpdateSettings={updateSettings}
              onLogin={handleLogin}
              onDone={() => {
                sendRuntimeMessage<HistoryItem[]>({ type: 'GET_HISTORY' })
                  .then((h) => Array.isArray(h) && setHistory(h))
                  .catch(() => {});
              }}
            />
          </>
        )}

        {tab === 'compare' && (
          <div className="st-stack" style={{ gap: 12 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.comparePrompt}</div>
            <textarea
              className="st-textarea"
              placeholder={t.inputPlaceholder}
              value={compareInput}
              onChange={(e) => setCompareInput(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  runCompareAll();
                }
              }}
            />
            <button
              className="st-btn st-btn-primary"
              onClick={runCompareAll}
              disabled={!compareInput.trim()}
            >
              <Sparkles size={14} />
              <span>{t.compareAll}</span>
            </button>

            <div className="st-stack" style={{ gap: 10 }}>
              {WEB_PROVIDER_LIST.map((id) => {
                const cell = compareResults[id];
                const meta = WEB_PROVIDERS[id];
                return (
                  <div key={id} className="st-card st-stack" style={{ gap: 8 }}>
                    <div className="st-between">
                      <div className="st-row" style={{ gap: 6 }}>
                        <ProviderIcon id={id} size={14} />
                        <span style={{ fontWeight: 650 }}>{meta.name}</span>
                      </div>
                      {cell.text && (
                        <button
                          className="st-btn st-btn-ghost st-btn-sm"
                          onClick={() => copyText(`cmp-${id}`, cell.text)}
                        >
                          {copiedId === `cmp-${id}` ? <Check size={12} /> : <Copy size={12} />}
                        </button>
                      )}
                    </div>

                    {cell.error ? (
                      <div className="st-error-banner">
                        <div>{cell.error}</div>
                        {cell.code === 'LOGIN_REQUIRED' && (
                          <button
                            className="st-btn st-btn-primary st-btn-sm"
                            style={{ alignSelf: 'flex-start' }}
                            onClick={() => handleLogin(id)}
                          >
                            <ExternalLink size={11} />
                            <span>{t.signIn}</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      <div
                        style={{
                          fontSize: 13,
                          lineHeight: 1.6,
                          color: cell.text ? 'var(--text)' : 'var(--text-muted)',
                          whiteSpace: 'pre-wrap',
                        }}
                      >
                        {cell.text || (cell.loading ? '' : '—')}
                        {cell.loading && <span className="st-cursor" />}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'history' && (
          <div className="st-stack" style={{ gap: 10 }}>
            <div className="st-between">
              <span className="st-label">
                {t.history} ({history.length})
              </span>
              {history.length > 0 && (
                <button
                  className="st-btn st-btn-ghost st-btn-sm"
                  onClick={async () => {
                    await sendRuntimeMessage({ type: 'CLEAR_HISTORY' });
                    setHistory([]);
                  }}
                >
                  <Trash2 size={12} />
                  <span>{t.clearHistory}</span>
                </button>
              )}
            </div>

            {history.length === 0 ? (
              <div
                className="st-card"
                style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '28px 12px' }}
              >
                {t.noHistory}
              </div>
            ) : (
              history.map((item) => (
                <div key={item.id} className="st-card st-stack" style={{ gap: 6 }}>
                  <div className="st-between" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    <span>
                      {item.provider.toUpperCase()} · {item.targetLanguage} · {item.style}
                    </span>
                    <button
                      className="st-btn st-btn-ghost st-btn-sm"
                      onClick={() => copyText(item.id, item.translatedText)}
                    >
                      {copiedId === item.id ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {item.sourceText.slice(0, 140)}
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                    {item.translatedText}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </main>
    </div>
  );
}
