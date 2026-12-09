export type ProviderId = 'chatgpt' | 'claude' | 'gemini' | 'custom';

export type WebProviderId = 'chatgpt' | 'claude' | 'gemini';

export type ProviderStatusState =
  | 'connected'
  | 'login_required'
  | 'checking'
  | 'busy'
  | 'error'
  | 'unknown';

export interface ProviderStatus {
  id: WebProviderId;
  state: ProviderStatusState;
  accountLabel?: string;
  lastCheckedAt: number;
  errorMessage?: string;
}

export type TranslationStyle = 'natural' | 'academic' | 'concise' | 'literal';

export type PageDisplayMode = 'bilingual' | 'replace';

export type ThemeMode = 'system' | 'light' | 'dark';

export type UILanguage = 'auto' | 'zh-CN' | 'en';

export interface CustomEndpointConfig {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface SubTransSettings {
  activeProvider: ProviderId;
  autoFallback: boolean;
  fallbackOrder: WebProviderId[];
  targetLanguage: string;
  secondaryLanguage: string; // Used when source text is already in targetLanguage
  style: TranslationStyle;
  pageDisplayMode: PageDisplayMode;
  enableSelectionTrigger: boolean;
  theme: ThemeMode;
  uiLanguage: UILanguage;
  autoCloseIdleProviderTabs: boolean;
  customEndpoint: CustomEndpointConfig;
}

export interface TranslationRequest {
  requestId: string;
  text: string;
  targetLanguage: string;
  sourceLanguage?: string;
  style: TranslationStyle;
  provider?: ProviderId;
  context?: string;
}

export interface BatchTranslationRequest {
  requestId: string;
  items: { id: string; text: string }[];
  targetLanguage: string;
  style: TranslationStyle;
  provider?: ProviderId;
}

export interface StreamChunkEvent {
  type: 'chunk';
  requestId: string;
  provider: ProviderId;
  delta?: string;
  fullText: string;
}

export interface StreamDoneEvent {
  type: 'done';
  requestId: string;
  provider: ProviderId;
  fullText: string;
  fromCache?: boolean;
  fallbackFrom?: ProviderId;
}

export interface StreamErrorEvent {
  type: 'error';
  requestId: string;
  provider: ProviderId;
  code: 'LOGIN_REQUIRED' | 'RATE_LIMITED' | 'TIMEOUT' | 'CANCELLED' | 'NETWORK' | 'UNKNOWN';
  message: string;
}

export type StreamEvent = StreamChunkEvent | StreamDoneEvent | StreamErrorEvent;

export interface HistoryItem {
  id: string;
  sourceText: string;
  translatedText: string;
  targetLanguage: string;
  provider: ProviderId;
  style: TranslationStyle;
  createdAt: number;
}

export interface ProviderDailyUsage {
  date: string; // YYYY-MM-DD
  requests: number;
  characters: number;
}

export type UsageStats = Record<ProviderId, ProviderDailyUsage>;

// Background <-> UI/Content messages
export type RuntimeMessage =
  | { type: 'GET_SETTINGS' }
  | { type: 'SAVE_SETTINGS'; settings: Partial<SubTransSettings> }
  | { type: 'GET_PROVIDER_STATUSES'; forceRefresh?: boolean }
  | { type: 'OPEN_PROVIDER_LOGIN'; provider: WebProviderId }
  | { type: 'GET_USAGE_STATS' }
  | { type: 'GET_HISTORY' }
  | { type: 'CLEAR_HISTORY' }
  | { type: 'CLEAR_CACHE' }
  | { type: 'TRANSLATE_BATCH'; payload: BatchTranslationRequest }
  | { type: 'TOGGLE_PAGE_TRANSLATE' }
  | { type: 'TRANSLATE_SELECTION'; text?: string }
  | { type: 'GET_PAGE_STATE' }
  | { type: 'OPEN_SIDE_PANEL' };

// Background <-> Provider Bridge content script messages
export type BridgeMessage =
  | { type: 'BRIDGE_PING' }
  | { type: 'BRIDGE_CHECK_AUTH' }
  | {
      type: 'BRIDGE_TRANSLATE';
      requestId: string;
      prompt: string;
    }
  | { type: 'BRIDGE_ABORT'; requestId: string };

export interface BridgeAuthResult {
  loggedIn: boolean;
  accountLabel?: string;
  reason?: string;
}
