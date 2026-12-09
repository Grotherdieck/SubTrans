import type { SubTransSettings, WebProviderId, TranslationStyle } from './types';

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  promptName: string;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', promptName: 'Simplified Chinese' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文', promptName: 'Traditional Chinese' },
  { code: 'en', name: 'English', nativeName: 'English', promptName: 'English' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', promptName: 'Japanese' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', promptName: 'Korean' },
  { code: 'fr', name: 'French', nativeName: 'Français', promptName: 'French' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', promptName: 'German' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', promptName: 'Spanish' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', promptName: 'Portuguese' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', promptName: 'Russian' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', promptName: 'Italian' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', promptName: 'Arabic' },
];

export interface ProviderMeta {
  id: WebProviderId;
  name: string;
  shortName: string;
  url: string;
  loginUrl: string;
  originPattern: string;
  accentColor: string;
  tagline: string;
}

export const WEB_PROVIDERS: Record<WebProviderId, ProviderMeta> = {
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    shortName: 'GPT',
    url: 'https://chatgpt.com/?temporary-chat=true&model=gpt-5-6-instant',
    loginUrl: 'https://chatgpt.com/',
    originPattern: 'https://chatgpt.com/*',
    accentColor: '#10A37F',
    tagline: 'Instant temporary chat · Fast & private',
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    shortName: 'Claude',
    url: 'https://claude.ai/new',
    loginUrl: 'https://claude.ai/login',
    originPattern: 'https://claude.ai/*',
    accentColor: '#D97757',
    tagline: 'Nuanced · Literary & accurate',
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    shortName: 'Gemini',
    url: 'https://gemini.google.com/app',
    loginUrl: 'https://gemini.google.com/app',
    originPattern: 'https://gemini.google.com/*',
    accentColor: '#4285F4',
    tagline: 'Google session · High speed',
  },
};

export const WEB_PROVIDER_LIST: WebProviderId[] = ['chatgpt', 'claude', 'gemini'];

export const TRANSLATION_STYLES: { id: TranslationStyle; labelEn: string; labelZh: string }[] = [
  { id: 'natural', labelEn: 'Natural', labelZh: '自然地道' },
  { id: 'academic', labelEn: 'Academic', labelZh: '学术专业' },
  { id: 'concise', labelEn: 'Concise', labelZh: '精炼简洁' },
  { id: 'literal', labelEn: 'Literal', labelZh: '忠实直译' },
];

export const DEFAULT_SETTINGS: SubTransSettings = {
  activeProvider: 'chatgpt',
  autoFallback: true,
  fallbackOrder: ['chatgpt', 'claude', 'gemini'],
  targetLanguage: 'zh-CN',
  secondaryLanguage: 'en',
  style: 'natural',
  pageDisplayMode: 'bilingual',
  enableSelectionTrigger: true,
  theme: 'system',
  uiLanguage: 'auto',
  autoCloseIdleProviderTabs: false,
  customEndpoint: {
    enabled: false,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
  },
};

export const PORT_NAME_TRANSLATE = 'subtrans-translate-stream';
export const PORT_NAME_BRIDGE = 'subtrans-provider-bridge';

export function getLanguageMeta(code: string): LanguageOption {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}
