interface GeminiTokens {
  snlm0e: string;
  cfb2h: string;
  fdrfje: string;
  fetchedAt: number;
}

let cachedTokens: GeminiTokens | null = null;

async function fetchGeminiTokens(signal: AbortSignal): Promise<GeminiTokens> {
  if (cachedTokens && Date.now() - cachedTokens.fetchedAt < 1000 * 60 * 15) {
    return cachedTokens;
  }

  const res = await fetch('https://gemini.google.com/app', {
    credentials: 'include',
    redirect: 'follow',
    cache: 'no-store',
    signal,
  });

  if (res.url.includes('accounts.google.com')) {
    throw new Error('LOGIN_REQUIRED: Please sign in to Gemini first.');
  }
  if (!res.ok) {
    throw new Error(`DIRECT_FALLBACK: Gemini page HTTP ${res.status}`);
  }

  const html = await res.text();
  const snlm0e = html.match(/"SNlM0e":"([^"]+)"/)?.[1];
  const cfb2h = html.match(/"cfb2h":"([^"]+)"/)?.[1] || '';
  const fdrfje = html.match(/"FdrFJe":"([^"]+)"/)?.[1] || '';

  if (!snlm0e) {
    throw new Error('LOGIN_REQUIRED: Please sign in to Gemini first.');
  }

  cachedTokens = { snlm0e, cfb2h, fdrfje, fetchedAt: Date.now() };
  return cachedTokens;
}

/**
 * Extracts the assistant's text payload from Gemini's batchexecute/StreamGenerate wire format.
 */
export function parseGeminiStreamPayload(rawText: string): string {
  let best = '';
  const lines = rawText.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('[[')) continue;
    try {
      const outer = JSON.parse(trimmed) as unknown[];
      for (const item of outer) {
        if (!Array.isArray(item) || typeof item[2] !== 'string') continue;
        const inner = JSON.parse(item[2]) as unknown[];
        // Typical Gemini response path: inner[4][0][1][0]
        const candidates = inner?.[4];
        if (Array.isArray(candidates) && Array.isArray(candidates[0])) {
          const textParts = candidates[0]?.[1];
          if (Array.isArray(textParts) && typeof textParts[0] === 'string' && textParts[0].trim()) {
            best = textParts[0].trim();
          }
        }
      }
    } catch {
      // ignore non-JSON framing chunks
    }
  }
  return best;
}

/**
 * Zero-tab, zero-window direct Gemini web-session client using the user's Google cookies.
 */
export async function streamGeminiDirect(
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  const tokens = await fetchGeminiTokens(signal);
  const reqId = Math.floor(100000 + Math.random() * 900000);
  const query = new URLSearchParams({
    bl: tokens.cfb2h,
    'f.sid': tokens.fdrfje,
    hl: 'en',
    _reqid: String(reqId),
    rt: 'c',
  });

  const innerReq = JSON.stringify([[prompt], null, ['', '', '']]);
  const fReq = JSON.stringify([null, innerReq]);
  const form = new URLSearchParams({
    'f.req': fReq,
    at: tokens.snlm0e,
  });

  const res = await fetch(
    `https://gemini.google.com/_/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate?${query.toString()}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: form.toString(),
      signal,
    },
  );

  if (res.status === 401 || res.status === 403) {
    cachedTokens = null;
    throw new Error('LOGIN_REQUIRED: Please sign in to Gemini first.');
  }
  if (res.status === 429) {
    throw new Error('RATE_LIMITED: Gemini rate limit reached.');
  }
  if (!res.ok || !res.body) {
    throw new Error(`DIRECT_FALLBACK: Gemini StreamGenerate HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let accumulatedRaw = '';
  let lastExtracted = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    accumulatedRaw += decoder.decode(value, { stream: true });
    const parsed = parseGeminiStreamPayload(accumulatedRaw);
    if (parsed && parsed !== lastExtracted) {
      lastExtracted = parsed;
      onChunk(parsed);
    }
  }

  const final = parseGeminiStreamPayload(accumulatedRaw) || lastExtracted;
  if (!final) {
    cachedTokens = null;
    throw new Error('DIRECT_FALLBACK: Unable to parse Gemini response');
  }
  return final;
}
