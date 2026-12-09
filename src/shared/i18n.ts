import type { UILanguage } from './types';

export type Locale = 'zh-CN' | 'en';

export interface Messages {
  appName: string;
  tagline: string;
  translatePage: string;
  restorePage: string;
  translatingPage: string;
  bilingual: string;
  replace: string;
  accounts: string;
  connected: string;
  loginRequired: string;
  checking: string;
  busy: string;
  unknown: string;
  signIn: string;
  refresh: string;
  inputPlaceholder: string;
  translate: string;
  translating: string;
  copy: string;
  copied: string;
  listen: string;
  stop: string;
  clear: string;
  swap: string;
  sidePanel: string;
  settings: string;
  compare: string;
  history: string;
  translator: string;
  todayUsage: string;
  requests: string;
  chars: string;
  noHistory: string;
  clearHistory: string;
  clearCache: string;
  cacheCleared: string;
  style: string;
  targetLang: string;
  secondaryLang: string;
  autoFallback: string;
  autoFallbackDesc: string;
  selectionTrigger: string;
  selectionTriggerDesc: string;
  theme: string;
  themeSystem: string;
  themeLight: string;
  themeDark: string;
  uiLanguage: string;
  saved: string;
  comparePrompt: string;
  compareAll: string;
  loginHint: string;
  fallbackNotice: string;
  customEndpoint: string;
  customEndpointDesc: string;
  shortcuts: string;
  shortcutSelection: string;
  shortcutPage: string;
  shortcutPanel: string;
  sourceText: string;
  retranslate: string;
}

export const DICTIONARY: Record<Locale, Messages> = {
  'zh-CN': {
    appName: 'SubTrans',
    tagline: '用自己的 AI 订阅优雅翻译',
    translatePage: '沉浸式翻译当前页',
    restorePage: '恢复原文',
    translatingPage: '正在翻译页面…',
    bilingual: '双语对照',
    replace: '替换原文',
    accounts: 'AI 订阅账号',
    connected: '已登录',
    loginRequired: '需登录',
    checking: '检测中',
    busy: '翻译中',
    unknown: '待检测',
    signIn: '去登录',
    refresh: '刷新状态',
    inputPlaceholder: '输入或粘贴文本，按 ⌘/Ctrl + Enter 立即翻译…',
    translate: '翻译',
    translating: '翻译中…',
    copy: '复制',
    copied: '已复制',
    listen: '朗读',
    stop: '停止',
    clear: '清空',
    swap: '切换方向',
    sidePanel: '侧边栏',
    settings: '设置',
    compare: '多模型对比',
    history: '历史记录',
    translator: '文本翻译',
    todayUsage: '今日自有额度使用',
    requests: '次',
    chars: '字',
    noHistory: '暂无翻译记录',
    clearHistory: '清空历史',
    clearCache: '清理翻译缓存',
    cacheCleared: '缓存已清理',
    style: '翻译风格',
    targetLang: '目标语言',
    secondaryLang: '母语反向目标',
    autoFallback: '额度受限时自动切换',
    autoFallbackDesc: '当主 AI 触发限流或未登录时，自动切到下一个已登录的订阅账号',
    selectionTrigger: '划词浮标',
    selectionTriggerDesc: '选中网页文本时在旁边显示轻量级翻译图标',
    theme: '外观主题',
    themeSystem: '跟随系统',
    themeLight: '浅色',
    themeDark: '深色',
    uiLanguage: '界面语言',
    saved: '已保存',
    comparePrompt: '输入一段文本，同时用 ChatGPT、Claude 和 Gemini 对比翻译质量',
    compareAll: '同时对比翻译',
    loginHint: '请先登录该 AI 网页账号，登录完成后即可直接使用你的订阅额度。',
    fallbackNotice: '已自动切换至',
    customEndpoint: '自定义 OpenAI 兼容接口（可选）',
    customEndpointDesc: '默认无需配置；如果你希望额外接入本地 Ollama 或自有 API，可在此开启',
    shortcuts: '快捷键',
    shortcutSelection: '翻译选中文本',
    shortcutPage: '切换双语网页翻译',
    shortcutPanel: '打开侧边栏',
    sourceText: '原文',
    retranslate: '重新翻译',
  },
  en: {
    appName: 'SubTrans',
    tagline: 'Translate with your own AI subscriptions',
    translatePage: 'Translate This Page',
    restorePage: 'Show Original',
    translatingPage: 'Translating page…',
    bilingual: 'Bilingual',
    replace: 'Replace',
    accounts: 'AI Subscriptions',
    connected: 'Connected',
    loginRequired: 'Sign in',
    checking: 'Checking',
    busy: 'Busy',
    unknown: 'Idle',
    signIn: 'Sign in',
    refresh: 'Refresh',
    inputPlaceholder: 'Type or paste text, press ⌘/Ctrl + Enter to translate…',
    translate: 'Translate',
    translating: 'Translating…',
    copy: 'Copy',
    copied: 'Copied',
    listen: 'Listen',
    stop: 'Stop',
    clear: 'Clear',
    swap: 'Swap',
    sidePanel: 'Side Panel',
    settings: 'Settings',
    compare: 'Compare AI',
    history: 'History',
    translator: 'Translate',
    todayUsage: "Today's Own-Quota Usage",
    requests: 'req',
    chars: 'chars',
    noHistory: 'No translation history yet',
    clearHistory: 'Clear History',
    clearCache: 'Clear Cache',
    cacheCleared: 'Cache cleared',
    style: 'Style',
    targetLang: 'Target Language',
    secondaryLang: 'Secondary Language',
    autoFallback: 'Auto-fallback on limit',
    autoFallbackDesc: 'Automatically switch to the next logged-in AI if the active one hits a rate limit',
    selectionTrigger: 'Selection Floating Pill',
    selectionTriggerDesc: 'Show a subtle translate button when selecting text on any webpage',
    theme: 'Appearance',
    themeSystem: 'System',
    themeLight: 'Light',
    themeDark: 'Dark',
    uiLanguage: 'Interface Language',
    saved: 'Saved',
    comparePrompt: 'Compare translations side-by-side across ChatGPT, Claude, and Gemini',
    compareAll: 'Compare All',
    loginHint: 'Sign in to this AI web account first to use your existing subscription quota.',
    fallbackNotice: 'Auto-switched to',
    customEndpoint: 'Custom OpenAI-Compatible Endpoint (Optional)',
    customEndpointDesc: 'Not needed by default. Enable only if you also want to connect Ollama or a custom API.',
    shortcuts: 'Keyboard Shortcuts',
    shortcutSelection: 'Translate selected text',
    shortcutPage: 'Toggle bilingual page translation',
    shortcutPanel: 'Open Side Panel',
    sourceText: 'Source',
    retranslate: 'Retranslate',
  },
};

export function resolveLocale(uiLanguage: UILanguage): Locale {
  if (uiLanguage === 'zh-CN' || uiLanguage === 'en') {
    return uiLanguage;
  }
  const navLang = typeof navigator !== 'undefined' ? navigator.language : 'en';
  return navLang.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en';
}

export function getMessages(uiLanguage: UILanguage = 'auto'): Messages {
  return DICTIONARY[resolveLocale(uiLanguage)];
}
