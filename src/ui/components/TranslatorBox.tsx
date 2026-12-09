import { useRef, useState } from 'react';
import { Copy, Check, Volume2, Square, Sparkles, ExternalLink } from 'lucide-react';
import { LANGUAGES, TRANSLATION_STYLES, WEB_PROVIDERS } from '../../shared/constants';
import { resolveLocale, type Messages } from '../../shared/i18n';
import { streamTranslation, type StreamHandle } from '../../shared/messaging';
import type {
  ProviderId,
  SubTransSettings,
  TranslationStyle,
  WebProviderId,
} from '../../shared/types';

interface TranslatorBoxProps {
  settings: SubTransSettings;
  t: Messages;
  compact?: boolean;
  onUpdateSettings: (patch: Partial<SubTransSettings>) => void;
  onLogin: (provider: WebProviderId) => void;
  onDone?: () => void;
}

export function TranslatorBox({
  settings,
  t,
  compact = false,
  onUpdateSettings,
  onLogin,
  onDone,
}: TranslatorBoxProps) {
  const [source, setSource] = useState('');
  const [output, setOutput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [usedProvider, setUsedProvider] = useState<ProviderId | null>(null);
  const [fallbackFrom, setFallbackFrom] = useState<ProviderId | null>(null);
  const [error, setError] = useState<{ code: string; message: string; provider: ProviderId } | null>(
    null,
  );
  const handleRef = useRef<StreamHandle | null>(null);
  const locale = resolveLocale(settings.uiLanguage);

  const runTranslate = () => {
    const text = source.trim();
    if (!text) return;

    handleRef.current?.cancel();
    setOutput('');
    setError(null);
    setFallbackFrom(null);
    setStreaming(true);

    handleRef.current = streamTranslation(
      {
        text,
        targetLanguage: settings.targetLanguage,
        style: settings.style,
      },
      (event) => {
        if (event.type === 'chunk') {
          setOutput(event.fullText);
          setUsedProvider(event.provider);
        } else if (event.type === 'done') {
          setOutput(event.fullText);
          setUsedProvider(event.provider);
          setFallbackFrom(event.fallbackFrom ?? null);
          setStreaming(false);
          onDone?.();
        } else if (event.type === 'error') {
          setStreaming(false);
          setError({
            code: event.code,
            message: event.message,
            provider: event.provider,
          });
        }
      },
    );
  };

  const stopTranslate = () => {
    handleRef.current?.cancel();
    handleRef.current = null;
    setStreaming(false);
  };

  const handleCopy = async () => {
    if (!output) return;
    await navigator.clipboard.writeText(output);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const handleSpeak = () => {
    if (!output || typeof speechSynthesis === 'undefined') return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(output));
  };

  return (
    <div className="st-stack" style={{ gap: 10 }}>
      <div className="st-between" style={{ gap: 6 }}>
        <select
          className="st-select"
          style={{ flex: 1 }}
          value={settings.targetLanguage}
          onChange={(e) => onUpdateSettings({ targetLanguage: e.target.value })}
          aria-label={t.targetLang}
        >
          {LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.nativeName} ({lang.code})
            </option>
          ))}
        </select>

        <select
          className="st-select"
          value={settings.style}
          onChange={(e) => onUpdateSettings({ style: e.target.value as TranslationStyle })}
          aria-label={t.style}
        >
          {TRANSLATION_STYLES.map((st) => (
            <option key={st.id} value={st.id}>
              {locale === 'zh-CN' ? st.labelZh : st.labelEn}
            </option>
          ))}
        </select>
      </div>

      <textarea
        className="st-textarea"
        style={{ minHeight: compact ? 74 : 110 }}
        placeholder={t.inputPlaceholder}
        value={source}
        onChange={(e) => setSource(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            runTranslate();
          }
        }}
      />

      <div className="st-between">
        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
          {source.length > 0 ? `${source.length} ${t.chars}` : ''}
        </span>
        <div className="st-row" style={{ gap: 6 }}>
          {source && !streaming && (
            <button
              className="st-btn st-btn-sm"
              onClick={() => {
                setSource('');
                setOutput('');
                setError(null);
              }}
            >
              {t.clear}
            </button>
          )}
          {streaming ? (
            <button className="st-btn st-btn-sm" onClick={stopTranslate}>
              <Square size={12} />
              <span>{t.stop}</span>
            </button>
          ) : (
            <button
              className="st-btn st-btn-primary st-btn-sm"
              onClick={runTranslate}
              disabled={!source.trim()}
            >
              <Sparkles size={12} />
              <span>{t.translate}</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="st-error-banner">
          <div>{error.message}</div>
          {error.code === 'LOGIN_REQUIRED' && error.provider !== 'custom' && (
            <button
              className="st-btn st-btn-primary st-btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => onLogin(error.provider as WebProviderId)}
            >
              <ExternalLink size={12} />
              <span>
                {t.signIn} · {WEB_PROVIDERS[error.provider as WebProviderId].name}
              </span>
            </button>
          )}
        </div>
      )}

      {(output || streaming) && !error && (
        <div className="st-stack" style={{ gap: 6 }}>
          <div className="st-output-box">
            {output}
            {streaming && <span className="st-cursor" />}
          </div>

          <div className="st-between" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            <span>
              {usedProvider ? usedProvider.toUpperCase() : settings.activeProvider.toUpperCase()}
              {fallbackFrom ? ` · ${t.fallbackNotice} ${usedProvider}` : ''}
            </span>
            <div className="st-row" style={{ gap: 4 }}>
              <button className="st-btn st-btn-ghost st-btn-sm" onClick={handleSpeak} disabled={!output}>
                <Volume2 size={12} />
                <span>{t.listen}</span>
              </button>
              <button className="st-btn st-btn-ghost st-btn-sm" onClick={handleCopy} disabled={!output}>
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? t.copied : t.copy}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
