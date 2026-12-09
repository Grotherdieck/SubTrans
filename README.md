<div align="center">

<img src="public/icons/icon.svg" width="72" height="72" alt="SubTrans Icon" />

# SubTrans

**Translate web pages & selected text using your own AI subscriptions (ChatGPT, Claude, Gemini) — zero extra API keys or fees.**

用你自己的 AI 订阅账号（ChatGPT / Claude / Gemini）额度进行优雅的网页与划词翻译，无需额外购买 API Key。

</div>

---

## ✨ Features / 核心特性

- **Own-Subscription Web Bridge（零 API Key，直接使用自有订阅额度）**
  - **ChatGPT (`chatgpt.com`)**：自动使用临时会话（`?temporary-chat=true`），不污染你的聊天记录。
  - **Claude (`claude.ai`)**：优先走同源 SSE 流式接口并在完成后自动清理临时对话，同时内置 DOM 桥接兜底。
  - **Gemini (`gemini.google.com`)**：直接复用浏览器 Google 登录态进行实时流式翻译。
- **Auto-Fallback（额度受限自动容灾切换）**
  - 主 AI 未登录或触发限流时，自动平滑切换到下一个已登录的订阅账号。
- **Three Seamless Experiences（三种优雅翻译体验）**
  1. **Shadow DOM 划词翻译卡片**：选中任意文本出现轻量浮标，点击即可流式翻译；支持拖拽、卡片内一键切换 GPT/Claude/Gemini 重译、朗读（TTS）与一键复制，且样式与原网页完全隔离。
  2. **沉浸式双语网页翻译**：基于 `IntersectionObserver` 可视区优先翻译 + 智能分批（节省订阅额度），自动跳过代码块、导航与页脚，支持「双语对照 / 替换原文」实时切换与一键恢复原文。
  3. **Popup & Side Panel（侧边栏多模型对比）**：弹窗提供一键整页翻译与即时输入框；侧边栏支持 **ChatGPT / Claude / Gemini 三模型同时流式对比翻译** 以及本地翻译历史。
- **Quota-Friendly Design（省额度设计）**
  - 内置 LRU + TTL 本地翻译缓存，重复浏览同一页面秒出结果，不消耗额外订阅额度；附带今日各模型请求数与字数统计。
- **Optional OpenAI-Compatible Endpoint（可选自定义接口）**
  - 设置页支持额外开启本地 Ollama 或 OpenAI 兼容接口作为扩展补充。

---

## 🚀 Quick Start / 安装使用

### 1. Build from source / 本地构建

```bash
git clone git@github.com:Grotherdieck/SubTrans.git
cd SubTrans
npm install
npm run build
```

### 2. Load in Chrome / 加载到 Chrome

1. 打开 Chrome 地址栏输入 `chrome://extensions`
2. 开启右上角 **开发者模式（Developer mode）**
3. 点击 **加载已解压的扩展程序（Load unpacked）**，选择项目中的 `dist/` 目录
4. 点击扩展图标，在 **ChatGPT / Claude / Gemini** 中任意登录你已有的网页订阅账号即可使用！

---

## ⌨️ Shortcuts / 快捷键

| Shortcut | Action |
| --- | --- |
| `Alt + T` | Translate selected text / 翻译选中文本 |
| `Alt + P` | Toggle immersive bilingual page translation / 切换双语网页翻译 |
| `Alt + S` | Open SubTrans Side Panel / 打开侧边栏（含三模型对比） |

---

## 🏗️ Architecture / 架构概览

```text
src/
├── shared/        # Types, i18n (zh-CN/en), prompt & batch parser, LRU cache, storage
├── background/    # Manifest V3 Service Worker, ProviderManager (tab pool, queue, auto-fallback)
├── providers/     # Same-origin web-session bridges for ChatGPT, Claude, and Gemini
├── content/       # Shadow DOM selection popover, DOM extractor, bilingual page translator
└── ui/            # React + TypeScript Popup, Side Panel (3-AI Compare + History), Options
```

---

## 🧪 Development & Testing / 开发与测试

```bash
npm run typecheck   # TypeScript strict check
npm test            # Run Vitest unit tests
npm run icons       # Regenerate brand PNG icons from scripts/generate-icons.mjs
npm run build       # Build production Manifest V3 extension into dist/
```

## License

MIT
