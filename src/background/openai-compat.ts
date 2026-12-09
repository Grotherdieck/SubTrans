import type { CustomEndpointConfig } from '../shared/types';

/**
 * Optional OpenAI-compatible SSE streaming client (e.g. local Ollama, custom gateway).
 */
export async function streamOpenAICompatible(
  config: CustomEndpointConfig,
  prompt: string,
  onChunk: (fullText: string) => void,
  signal: AbortSignal,
): Promise<string> {
  if (!config.baseUrl) {
    throw new Error('Custom endpoint Base URL is not configured.');
  }
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model || 'gpt-4o-mini',
      stream: true,
      temperature: 0.2,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });

  if (res.status === 429) {
    throw new Error('RATE_LIMITED: Custom endpoint rate limit reached.');
  }
  if (!res.ok || !res.body) {
    throw new Error(`Custom endpoint HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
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
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const json = JSON.parse(payload) as {
          choices?: { delta?: { content?: string } }[];
        };
        const piece = json.choices?.[0]?.delta?.content ?? '';
        if (piece) {
          accumulated += piece;
          onChunk(accumulated.trim());
        }
      } catch {
        // ignore partial JSON chunks
      }
    }
  }

  return accumulated.trim();
}
