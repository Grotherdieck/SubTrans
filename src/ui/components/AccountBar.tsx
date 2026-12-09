import { RefreshCw, ExternalLink } from 'lucide-react';
import { WEB_PROVIDERS, WEB_PROVIDER_LIST } from '../../shared/constants';
import type { Messages } from '../../shared/i18n';
import type { ProviderId, ProviderStatus, WebProviderId } from '../../shared/types';
import { ProviderIcon } from './ProviderBadge';

interface AccountBarProps {
  activeProvider: ProviderId;
  statuses: ProviderStatus[];
  refreshing: boolean;
  t: Messages;
  onSelect: (id: WebProviderId) => void;
  onLogin: (id: WebProviderId) => void;
  onRefresh: () => void;
}

export function AccountBar({
  activeProvider,
  statuses,
  refreshing,
  t,
  onSelect,
  onLogin,
  onRefresh,
}: AccountBarProps) {
  const statusMap = new Map(statuses.map((s) => [s.id, s]));

  const statusLabel = (state: ProviderStatus['state'] | undefined) => {
    switch (state) {
      case 'connected':
        return t.connected;
      case 'login_required':
        return t.loginRequired;
      case 'checking':
        return t.checking;
      case 'busy':
        return t.busy;
      default:
        return t.unknown;
    }
  };

  return (
    <div className="st-stack" style={{ gap: 8 }}>
      <div className="st-between">
        <span className="st-label">{t.accounts}</span>
        <button
          className="st-btn st-btn-ghost st-btn-sm"
          onClick={onRefresh}
          disabled={refreshing}
          title={t.refresh}
        >
          <RefreshCw size={12} style={{ animation: refreshing ? 'spin 1s linear infinite' : undefined }} />
          <span>{t.refresh}</span>
        </button>
      </div>

      <div className="st-provider-grid">
        {WEB_PROVIDER_LIST.map((id) => {
          const meta = WEB_PROVIDERS[id];
          const status = statusMap.get(id);
          const state = status?.state ?? 'unknown';
          const isActive = activeProvider === id;

          return (
            <div
              key={id}
              role="button"
              tabIndex={0}
              className="st-provider-card"
              data-active={String(isActive)}
              onClick={() => onSelect(id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') onSelect(id);
              }}
            >
              <div className="st-between">
                <div className="st-row" style={{ gap: 5 }}>
                  <ProviderIcon id={id} size={14} />
                  <span style={{ fontWeight: 650, fontSize: 12.5 }}>{meta.shortName}</span>
                </div>
                <span className="st-status-dot" data-state={state} />
              </div>

              <div className="st-between" style={{ fontSize: 11, color: 'var(--text-muted)', gap: 4 }}>
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {statusLabel(state)}
                </span>
                {state !== 'connected' && (
                  <button
                    className="st-btn-ghost"
                    style={{
                      padding: '1px 5px',
                      borderRadius: 5,
                      color: 'var(--accent)',
                      background: 'var(--accent-soft)',
                      fontSize: 10.5,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      border: 'none',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onLogin(id);
                    }}
                    title={t.signIn}
                  >
                    <span>{t.signIn}</span>
                    <ExternalLink size={9} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
