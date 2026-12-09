import { looksLikeRateLimit } from '../providers/base-bridge';

interface ClaudeOrg {
  uuid: string;
  name?: string;
}

/**
 * Zero-tab, zero-window direct Claude web-session streaming client.
 * Uses the user's browser cookies directly from the Service Worker and deletes the temp chat afterward.
 */
export async function streamClaudeDirect(
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const orgRes = await fetch('https://claude.ai/api/organizations', {
    credentials: 'include',
    cache: 'no-store',
    signal,
  });

  if (orgRes.status === 401 || orgRes.status === 403) {
    throw new Error('LOGIN_REQUIRED: Please sign in to Claude first.');
  }
  if (!orgRes.ok) {
    throw new Error(`DIRECT_FALLBACK: org HTTP ${orgRes.status}`);
  }

  const orgs = (await orgRes.json()) as ClaudeOrg[];
  const orgId = Array.isArray(orgs) ? orgs[0]?.uuid : undefined;
  if (!orgId) {
    throw new Error('LOGIN_REQUIRED: Please sign in to Claude first.');
  }

  const convUuid = crypto.randomUUID();
  const createRes = await fetch(`https://claude.ai/api/organizations/${orgId}/chat_conversations`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuid: convUuid, name: '' }),
    signal,
  });

  if (createRes.status === 429) {
    throw new Error('RATE_LIMITED: Claude rate limit reached.');
  }
  if (!createRes.ok) {
    throw new Error(`DIRECT_FALLBACK: create HTTP ${createRes.status}`);
  }

  try {
    const compRes = await fetch(
      `https://claude.ai/api/organizations/${orgId}/chat_conversations/${convUuid}/completion`,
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
      throw new Error(`DIRECT_FALLBACK: completion HTTP ${compRes.status}`);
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
            error?: { message?: string };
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
        } catch (err) {
          if (err instanceof Error && err.message.startsWith('RATE_LIMITED')) {
            throw err;
          }
        }
      }
    }

    const final = accumulated.trim();
    if (!final) throw new Error('DIRECT_FALLBACK: empty response');
    return final;
  } finally {
    fetch(`https://claude.ai/api/organizations/${orgId}/chat_conversations/${convUuid}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => {});
  }
}
