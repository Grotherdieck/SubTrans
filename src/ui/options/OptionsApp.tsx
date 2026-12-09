import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, Trash2, Check } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  LANGUAGES,
  TRANSLATION_STYLES,
  WEB_PROVIDERS,
  WEB_PROVIDER_LIST,
} from '../../shared/constants';
import { getMessages, resolveLocale } from '../../shared/i18n';
import { sendRuntimeMessage } from '../../shared/messaging';
import type {
  ProviderStatus,
  SubTransSettings,
  ThemeMode,
  TranslationStyle,
  UILanguage,
  UsageStats,
  WebProviderId,
} from '../../shared/types';
import { BrandMark, ProviderIcon } from '../components/ProviderBadge';

export function OptionsApp() {
  const [settings, setSettings] = useState<SubTransSettings>(DEFAULT_SETTINGS);
  const [statuses, setStatuses] = useState<ProviderStatus[]>([]);
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  const t = getMessages(settings.uiLanguage);
  const locale = resolveLocale(settings.uiLanguage);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 1800);
  };

  const applyTheme = (theme: ThemeMode) => {
    if (theme === 'system') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', theme);
    }
  };

  useEffect(() => {
    Promise.all([
      sendRuntimeMessage<SubTransSettings>({ type: 'GET_SETTINGS' }),
      sendRuntimeMessage<ProviderStatus[]>({ type: 'GET_PROVIDER_STATUSES', forceRefresh: false }),
      sendRuntimeMessage<UsageStats>({ type: 'GET_USAGE_STATS' }),
    ])
      .then(([s, st, u]) => {
        if (s) {
          setSettings(s);
          applyTheme(s.theme);
        }
        if (Array.isArray(st)) setStatuses(st);
        if (u) setUsage(u);
      })
      .catch(() => {});
  }, []);

  const update = async (patch: Partial<SubTransSettings>) => {
    const next = await sendRuntimeMessage<SubTransSettings>({
      type: 'SAVE_SETTINGS',
      settings: patch,
    });
    if (next) {
      setSettings(next);
      applyTheme(next.theme);
      showToast(t.saved);
    }
  };

  const refreshStatuses = async () => {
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

  const statusMap = new Map(statuses.map((s) => [s.id, s]));

  return (
    <div className="st-options-shell st-stack" style={{ gap: 22 }}>
      <header className="st-between">
        <div className="st-brand" style={{ gap: 10 }}>
          <BrandMark />
          <div>
            <div style={{ fontSize: 18, fontWeight: 750, letterSpacing: '-0.02em' }}>
              {t.appName}
            </div>
            <div className="st-brand-sub">{t.tagline}</div>
          </div>
        </div>
        {toast && (
          <span
            className="st-row"
            style={{
              gap: 5,
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--success)',
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(16, 185, 129, 0.1)',
            }}
          >
            <Check size={13} />
            {toast}
          </span>
        )}
      </header>

      {/* AI Subscription Accounts */}
      <section className="st-card st-stack" style={{ gap: 12 }}>
        <div className="st-between">
          <span className="st-label">{t.accounts}</span>
          <button className="st-btn st-btn-sm" onClick={refreshStatuses} disabled={refreshing}>
            <RefreshCw size={12} />
            <span>{t.refresh}</span>
          </button>
        </div>

        <div className="st-stack" style={{ gap: 8 }}>
          {WEB_PROVIDER_LIST.map((id) => {
            const meta = WEB_PROVIDERS[id];
            const st = statusMap.get(id);
            const state = st?.state ?? 'unknown';
            const u = usage?.[id];

            return (
              <div
                key={id}
                className="st-between"
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  border:
                    settings.activeProvider === id
                      ? '1px solid var(--accent)'
                      : '1px solid var(--border)',
                  background: 'var(--bg)',
                }}
              >
                <div className="st-row" style={{ gap: 10 }}>
                  <ProviderIcon id={id} size={18} />
                  <div>
                    <div className="st-row" style={{ gap: 6 }}>
                      <span style={{ fontWeight: 650 }}>{meta.name}</span>
                      <span className="st-status-dot" data-state={state} />
                      <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {st?.accountLabel ||
                          (state === 'connected'
                            ? t.connected
                            : state === 'login_required'
                              ? t.loginRequired
                              : t.unknown)}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {meta.tagline}
                      {u && u.requests > 0 ? ` · ${u.requests} ${t.requests} / ${u.characters} ${t.chars}` : ''}
                    </div>
                  </div>
                </div>

                <div className="st-row" style={{ gap: 6 }}>
                  <button
                    className={`st-btn st-btn-sm ${settings.activeProvider === id ? 'st-btn-primary' : ''}`}
                    onClick={() => update({ activeProvider: id })}
                  >
                    {settings.activeProvider === id ? 'Active' : 'Use'}
                  </button>
                  <button
                    className="st-btn st-btn-sm"
                    onClick={() =>
                      sendRuntimeMessage({ type: 'OPEN_PROVIDER_LOGIN', provider: id as WebProviderId })
                    }
                  >
                    <ExternalLink size={12} />
                    <span>{t.signIn}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="st-between" style={{ paddingTop: 6 }}>
          <div>
            <div style={{ fontWeight: 600 }}>{t.autoFallback}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.autoFallbackDesc}</div>
          </div>
          <button
            className="st-switch"
            data-checked={String(settings.autoFallback)}
            onClick={() => update({ autoFallback: !settings.autoFallback })}
            aria-label={t.autoFallback}
          />
        </div>
      </section>

      {/* Translation Preferences */}
      <section className="st-card st-stack" style={{ gap: 14 }}>
        <span className="st-label">{t.translator}</span>

        <div className="st-between">
          <span>{t.targetLang}</span>
          <select
            className="st-select"
            value={settings.targetLanguage}
            onChange={(e) => update({ targetLanguage: e.target.value })}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeName} ({l.code})
              </option>
            ))}
          </select>
        </div>

        <div className="st-between">
          <span>{t.secondaryLang}</span>
          <select
            className="st-select"
            value={settings.secondaryLanguage}
            onChange={(e) => update({ secondaryLanguage: e.target.value })}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeName} ({l.code})
              </option>
            ))}
          </select>
        </div>

        <div className="st-between">
          <span>{t.style}</span>
          <select
            className="st-select"
            value={settings.style}
            onChange={(e) => update({ style: e.target.value as TranslationStyle })}
          >
            {TRANSLATION_STYLES.map((st) => (
              <option key={st.id} value={st.id}>
                {locale === 'zh-CN' ? st.labelZh : st.labelEn}
              </option>
            ))}
          </select>
        </div>

        <div className="st-between">
          <div>
            <div style={{ fontWeight: 600 }}>{t.selectionTrigger}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.selectionTriggerDesc}</div>
          </div>
          <button
            className="st-switch"
            data-checked={String(settings.enableSelectionTrigger)}
            onClick={() => update({ enableSelectionTrigger: !settings.enableSelectionTrigger })}
            aria-label={t.selectionTrigger}
          />
        </div>
      </section>

      {/* Appearance & Shortcuts */}
      <section className="st-card st-stack" style={{ gap: 14 }}>
        <span className="st-label">{t.theme} & {t.shortcuts}</span>

        <div className="st-between">
          <span>{t.theme}</span>
          <div className="st-segmented">
            {(['system', 'light', 'dark'] as ThemeMode[]).map((mode) => (
              <button
                key={mode}
                className="st-seg-btn"
                data-active={String(settings.theme === mode)}
                onClick={() => update({ theme: mode })}
              >
                {mode === 'system' ? t.themeSystem : mode === 'light' ? t.themeLight : t.themeDark}
              </button>
            ))}
          </div>
        </div>

        <div className="st-between">
          <span>{t.uiLanguage}</span>
          <select
            className="st-select"
            value={settings.uiLanguage}
            onChange={(e) => update({ uiLanguage: e.target.value as UILanguage })}
          >
            <option value="auto">Auto</option>
            <option value="zh-CN">简体中文</option>
            <option value="en">English</option>
          </select>
        </div>

        <div className="st-stack" style={{ gap: 6, paddingTop: 4 }}>
          <div className="st-between">
            <span style={{ color: 'var(--text-secondary)' }}>{t.shortcutSelection}</span>
            <span className="st-kbd">Alt + T</span>
          </div>
          <div className="st-between">
            <span style={{ color: 'var(--text-secondary)' }}>{t.shortcutPage}</span>
            <span className="st-kbd">Alt + P</span>
          </div>
          <div className="st-between">
            <span style={{ color: 'var(--text-secondary)' }}>{t.shortcutPanel}</span>
            <span className="st-kbd">Alt + S</span>
          </div>
        </div>
      </section>

      {/* Optional Custom Endpoint & Cache */}
      <section className="st-card st-stack" style={{ gap: 12 }}>
        <div className="st-between">
          <div>
            <div style={{ fontWeight: 600 }}>{t.customEndpoint}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.customEndpointDesc}</div>
          </div>
          <button
            className="st-switch"
            data-checked={String(settings.customEndpoint.enabled)}
            onClick={() =>
              update({
                customEndpoint: {
                  ...settings.customEndpoint,
                  enabled: !settings.customEndpoint.enabled,
                },
              })
            }
          />
        </div>

        {settings.customEndpoint.enabled && (
          <div className="st-stack" style={{ gap: 8 }}>
            <input
              className="st-input"
              placeholder="Base URL (e.g. http://localhost:11434/v1)"
              value={settings.customEndpoint.baseUrl}
              onChange={(e) =>
                update({
                  customEndpoint: { ...settings.customEndpoint, baseUrl: e.target.value },
                })
              }
            />
            <input
              className="st-input"
              placeholder="Model (e.g. gpt-4o-mini / qwen2.5)"
              value={settings.customEndpoint.model}
              onChange={(e) =>
                update({
                  customEndpoint: { ...settings.customEndpoint, model: e.target.value },
                })
              }
            />
            <input
              className="st-input"
              type="password"
              placeholder="API Key (optional for local Ollama)"
              value={settings.customEndpoint.apiKey}
              onChange={(e) =>
                update({
                  customEndpoint: { ...settings.customEndpoint, apiKey: e.target.value },
                })
              }
            />
          </div>
        )}

        <div className="st-between" style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t.clearCache}</span>
          <button
            className="st-btn st-btn-sm"
            onClick={async () => {
              await sendRuntimeMessage({ type: 'CLEAR_CACHE' });
              showToast(t.cacheCleared);
            }}
          >
            <Trash2 size={12} />
            <span>{t.clearCache}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
