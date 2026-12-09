import {
  looksLikeRateLimit,
  registerProviderBridge,
  setEditorText,
  sleep,
  waitForElement,
} from './base-bridge';
import type { BridgeAuthResult } from '../shared/types';

interface ClaudeOrg {
  uuid: string;
  name?: string;
}

async function fetchClaudeOrg(): Promise<ClaudeOrg | null> {
  const res = await fetch('/api/organizations', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const orgs = (await res.json()) as ClaudeOrg[];
  if (!Array.isArray(orgs) || orgs.length === 0 || !orgs[0]?.uuid) {
    return null;
  }
  return orgs[0];
}

async function checkClaudeAuth(): Promise<BridgeAuthResult> {
  try {
    const org = await fetchClaudeOrg();
    if (org) {
      return {
        loggedIn: true,
        accountLabel: org.name || 'Claude',
      };
    }
    return { loggedIn: false, reason: 'Not signed in' };
  } catch (err) {
    return {
      loggedIn: false,
      reason: err instanceof Error ? err.message : 'Auth check failed',
    };
  }
}

/**
 * Fast path: Uses Claude's same-origin web API with automatic temporary conversation cleanup
 * so the user's Claude sidebar stays completely clean.
 */
async function translateViaClaudeApi(
  orgId: string,
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const convUuid = crypto.randomUUID();
  const createRes = await fetch(`/api/organizations/${orgId}/chat_conversations`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuid: convUuid, name: '' }),
    signal,
  });

  if (createRes.status === 401 || createRes.status === 403) {
    throw new Error('LOGIN_REQUIRED: Please sign in to Claude first.');
  }
  if (createRes.status === 429) {
    throw new Error('RATE_LIMITED: Claude rate limit reached.');
  }
  if (!createRes.ok) {
    throw new Error(`API_FALLBACK: create conversation HTTP ${createRes.status}`);
  }

  try {
    const compRes = await fetch(
      `/api/organizations/${orgId}/chat_conversations/${convUuid}/completion`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({
          prompt,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          attachments: [],
          files: [],
        }),
        signal,
      },
    );

    if (compRes.status === 429) {
      throw new Error('RATE_LIMITED: Claude usage limit reached.');
    }
    if (!compRes.ok || !compRes.body) {
      throw new Error(`API_FALLBACK: completion HTTP ${compRes.status}`);
    }

    const reader = compRes.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.slice(5).trim();
        if (!jsonStr || jsonStr === '[DONE]') continue;

        try {
          const payload = JSON.parse(jsonStr) as {
            completion?: string;
            delta?: { text?: string };
            error?: { message?: string; type?: string };
          };
          if (payload.error?.message) {
            if (looksLikeRateLimit(payload.error.message)) {
              throw new Error(`RATE_LIMITED: ${payload.error.message}`);
            }
            throw new Error(payload.error.message);
          }
          const piece = payload.completion ?? payload.delta?.text ?? '';
          if (piece) {
            accumulated += piece;
            onChunk(accumulated.trim());
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && parseErr.message.startsWith('RATE_LIMITED')) {
            throw parseErr;
          }
        }
      }
    }

    const final = accumulated.trim();
    if (!final) {
      throw new Error('API_FALLBACK: empty SSE response');
    }
    return final;
  } finally {
    // Clean up temporary conversation in the background so user's chat list stays tidy
    fetch(`/api/organizations/${orgId}/chat_conversations/${convUuid}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => {});
  }
}

/**
 * Resilient DOM fallback if Claude changes its internal web API schema.
 */
async function translateViaClaudeDom(
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const editor = await waitForElement<HTMLElement>(
    ['div.ProseMirror[contenteditable="true"]', '[contenteditable="true"][role="textbox"]'],
    15000,
    signal,
  );
  if (!editor) {
    throw new Error('Claude input box not found.');
  }

  const getResponses = () =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        '[data-is-streaming], .font-claude-message, .font-claude-response',
      ),
    );
  const prevCount = getResponses().length;

  setEditorText(editor, prompt);
  await sleep(180, signal);

  const sendBtn = await waitForElement<HTMLButtonElement>(
    ['button[aria-label*="Send" i]:not([disabled])', 'button[aria-label*="发送"]:not([disabled])'],
    4000,
    signal,
  );
  if (sendBtn) {
    sendBtn.click();
  } else {
    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  }

  const deadline = Date.now() + 90_000;
  let lastText = '';
  let stableSince = 0;

  while (Date.now() < deadline) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const nodes = getResponses();
    if (nodes.length > prevCount) {
      const latest = nodes[nodes.length - 1];
      const text = latest.innerText.trim();
      if (text && text !== lastText) {
        lastText = text;
        stableSince = Date.now();
        onChunk(text);
      }
      const streaming =
        latest.getAttribute('data-is-streaming') === 'true' ||
        Boolean(document.querySelector('button[aria-label*="Stop" i]'));
      if (!streaming && lastText && stableSince > 0 && Date.now() - stableSince >= 850) {
        return lastText;
      }
    }
    await sleep(160, signal);
  }

  if (lastText) return lastText;
  throw new Error('TIMEOUT: Claude took too long to respond.');
}

async function translateWithClaude(
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const org = await fetchClaudeOrg();
  if (!org) {
    throw new Error('LOGIN_REQUIRED: Please sign in to Claude first.');
  }

  try {
    return await translateViaClaudeApi(org.uuid, prompt, onChunk, signal);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith('API_FALLBACK:')) {
      return translateViaClaudeDom(prompt, onChunk, signal);
    }
    throw err;
  }
}

registerProviderBridge({
  providerId: 'claude',
  checkAuth: checkClaudeAuth,
  translate: translateWithClaude,
});
