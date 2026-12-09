export const PAGE_INJECTED_CSS = `
.subtrans-bilingual-block {
  display: block;
  margin-top: 6px;
  margin-bottom: 4px;
  padding: 6px 10px;
  border-left: 2.5px solid rgba(99, 102, 241, 0.55);
  background: rgba(99, 102, 241, 0.045);
  border-radius: 0 6px 6px 0;
  font-size: 0.96em;
  line-height: 1.65;
  color: inherit;
  opacity: 0.92;
  transition: opacity 0.2s ease, background-color 0.2s ease;
}

.subtrans-bilingual-block[data-loading="true"] {
  opacity: 0.55;
  font-style: italic;
}

@media (prefers-color-scheme: dark) {
  .subtrans-bilingual-block {
    border-left-color: rgba(129, 140, 248, 0.65);
    background: rgba(129, 140, 248, 0.08);
  }
}
`;

export const SHADOW_POPOVER_CSS = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --st-bg: rgba(255, 255, 255, 0.96);
  --st-surface: #f8fafc;
  --st-border: rgba(15, 23, 42, 0.1);
  --st-text: #0f172a;
  --st-text-muted: #64748b;
  --st-accent: #6366f1;
  --st-accent-soft: rgba(99, 102, 241, 0.1);
  --st-shadow: 0 20px 50px -12px rgba(15, 23, 42, 0.22), 0 4px 14px -2px rgba(15, 23, 42, 0.08);
}

:host([data-theme="dark"]) {
  --st-bg: rgba(17, 24, 39, 0.96);
  --st-surface: #1e293b;
  --st-border: rgba(255, 255, 255, 0.1);
  --st-text: #f8fafc;
  --st-text-muted: #94a3b8;
  --st-accent: #818cf8;
  --st-accent-soft: rgba(129, 140, 248, 0.16);
  --st-shadow: 0 24px 60px -12px rgba(0, 0, 0, 0.65), 0 4px 16px -2px rgba(0, 0, 0, 0.4);
}

* {
  box-sizing: border-box;
}

.st-trigger {
  position: fixed;
  z-index: 2147483646;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px 0 8px;
  border-radius: 999px;
  border: 1px solid var(--st-border);
  background: var(--st-bg);
  color: var(--st-text);
  box-shadow: 0 8px 24px -4px rgba(15, 23, 42, 0.2);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: -0.01em;
  transition: transform 0.15s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.15s ease;
  animation: stPopIn 0.16s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.st-trigger:hover {
  transform: translateY(-1px) scale(1.02);
  border-color: var(--st-accent);
}

.st-trigger-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: linear-gradient(135deg, #38bdf8, #818cf8, #c084fc);
}

.st-card {
  position: fixed;
  z-index: 2147483647;
  width: 390px;
  max-width: calc(100vw - 24px);
  max-height: min(520px, calc(100vh - 32px));
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid var(--st-border);
  background: var(--st-bg);
  color: var(--st-text);
  box-shadow: var(--st-shadow);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  overflow: hidden;
  animation: stCardIn 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.st-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--st-border);
  cursor: move;
  user-select: none;
  gap: 8px;
}

.st-brand {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.st-providers {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--st-surface);
  padding: 2px;
  border-radius: 8px;
  border: 1px solid var(--st-border);
}

.st-pill {
  border: none;
  background: transparent;
  color: var(--st-text-muted);
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s ease;
}

.st-pill:hover {
  color: var(--st-text);
}

.st-pill[data-active="true"] {
  background: var(--st-bg);
  color: var(--st-text);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
}

.st-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: none;
  background: transparent;
  color: var(--st-text-muted);
  cursor: pointer;
  font-size: 14px;
  transition: background 0.12s ease, color 0.12s ease;
}

.st-icon-btn:hover {
  background: var(--st-surface);
  color: var(--st-text);
}

.st-body {
  padding: 12px 14px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.st-source {
  font-size: 12px;
  line-height: 1.5;
  color: var(--st-text-muted);
  background: var(--st-surface);
  padding: 8px 10px;
  border-radius: 8px;
  max-height: 76px;
  overflow-y: auto;
  white-space: pre-wrap;
  word-break: break-word;
}

.st-result {
  font-size: 14px;
  line-height: 1.7;
  color: var(--st-text);
  white-space: pre-wrap;
  word-break: break-word;
  min-height: 44px;
}

.st-cursor {
  display: inline-block;
  width: 6px;
  height: 14px;
  margin-left: 3px;
  vertical-align: -2px;
  border-radius: 2px;
  background: var(--st-accent);
  animation: stBlink 0.9s infinite;
}

.st-error {
  padding: 10px 12px;
  border-radius: 9px;
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.22);
  color: #ef4444;
  font-size: 12.5px;
  line-height: 1.5;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.st-btn-primary {
  align-self: flex-start;
  border: none;
  border-radius: 7px;
  background: var(--st-accent);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  padding: 6px 12px;
  cursor: pointer;
}

.st-btn-primary:hover {
  opacity: 0.92;
}

.st-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-top: 1px solid var(--st-border);
  background: var(--st-surface);
  gap: 8px;
}

.st-meta {
  font-size: 11px;
  color: var(--st-text-muted);
  display: flex;
  align-items: center;
  gap: 6px;
}

.st-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.st-action-btn {
  border: 1px solid var(--st-border);
  background: var(--st-bg);
  color: var(--st-text);
  font-size: 11.5px;
  font-weight: 500;
  padding: 4px 9px;
  border-radius: 6px;
  cursor: pointer;
  transition: border-color 0.12s ease;
}

.st-action-btn:hover {
  border-color: var(--st-accent);
}

.st-page-pill {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2147483645;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px 7px 12px;
  border-radius: 999px;
  border: 1px solid var(--st-border);
  background: var(--st-bg);
  color: var(--st-text);
  box-shadow: var(--st-shadow);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  font-size: 12px;
  font-weight: 500;
  animation: stPopIn 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.st-page-pill-btn {
  border: 1px solid var(--st-border);
  background: var(--st-surface);
  color: var(--st-text);
  border-radius: 999px;
  padding: 3px 9px;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
}

.st-page-pill-btn:hover {
  border-color: var(--st-accent);
}

@keyframes stPopIn {
  from { opacity: 0; transform: translateY(4px) scale(0.95); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes stCardIn {
  from { opacity: 0; transform: translateY(6px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@keyframes stBlink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}
`;
