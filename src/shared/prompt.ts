import { getLanguageMeta } from './constants';
import type { TranslationStyle } from './types';

const STYLE_INSTRUCTIONS: Record<TranslationStyle, string> = {
  natural: 'Use natural, idiomatic phrasing that reads effortlessly to a native speaker.',
  academic: 'Use precise, formal, and scholarly terminology appropriate for technical or academic writing.',
  concise: 'Keep the translation crisp, clear, and concise while preserving every key meaning.',
  literal: 'Stay faithful to the original structure and wording as closely as clarity permits.',
};

/**
 * Heuristic check to detect whether text is predominantly Chinese (CJK).
 * Helps automatically flip to secondaryLanguage when user translates text already in targetLanguage.
 */
export function resolveEffectiveTargetLanguage(
  text: string,
  targetLanguage: string,
  secondaryLanguage: string,
): string {
  const cleaned = text.replace(/\s+/g, '');
  if (!cleaned) return targetLanguage;

  const cjkMatches = cleaned.match(/[\u4e00-\u9fff]/g) ?? [];
  const cjkRatio = cjkMatches.length / cleaned.length;

  const targetIsChinese = targetLanguage.startsWith('zh');
  if (targetIsChinese && cjkRatio >= 0.45 && secondaryLanguage && !secondaryLanguage.startsWith('zh')) {
    return secondaryLanguage;
  }

  const latinMatches = cleaned.match(/[A-Za-z]/g) ?? [];
  const latinRatio = latinMatches.length / cleaned.length;
  if (targetLanguage === 'en' && latinRatio >= 0.7 && secondaryLanguage && secondaryLanguage !== 'en') {
    return secondaryLanguage;
  }

  return targetLanguage;
}

/**
 * Build a clean, zero-chatter prompt for translating a single text selection or input.
 */
export function buildSingleTranslationPrompt(params: {
  text: string;
  targetLanguage: string;
  style: TranslationStyle;
  context?: string;
}): string {
  const lang = getLanguageMeta(params.targetLanguage);
  const styleRule = STYLE_INSTRUCTIONS[params.style];

  const lines = [
    `You are a professional translator. Translate the text inside <source> tags into ${lang.promptName}.`,
    `Style: ${styleRule}`,
    `Rules:`,
    `- Output ONLY the translated text. No greetings, explanations, quotes, or markdown fences.`,
    `- Preserve line breaks, inline code, URLs, product names, and technical identifiers accurately.`,
  ];

  if (params.context && params.context.trim()) {
    lines.push(`Page context (for disambiguation only, do not translate): ${params.context.trim().slice(0, 200)}`);
  }

  lines.push(`<source>\n${params.text.trim()}\n</source>`);
  return lines.join('\n');
}

/**
 * Build a structured batch prompt for immersive webpage translation.
 * Uses Markdown-safe [[0]] markers (never stripped by ChatGPT/Claude/Gemini HTML sanitizers).
 */
export function buildBatchTranslationPrompt(params: {
  items: { id: string; text: string }[];
  targetLanguage: string;
  style: TranslationStyle;
}): string {
  const lang = getLanguageMeta(params.targetLanguage);
  const styleRule = STYLE_INSTRUCTIONS[params.style];

  const blocks = params.items
    .map((item, idx) => `[[${idx}]] ${item.text.trim().replace(/\s+/g, ' ')}`)
    .join('\n');

  return [
    `Translate each numbered line below into ${lang.promptName}.`,
    `Style: ${styleRule}`,
    `Rules:`,
    `- Keep the exact [[N]] prefix at the start of each translated line.`,
    `- Output ONLY the translated lines. No intro, no notes, no extra blank lines.`,
    `- Preserve code identifiers, URLs, and product names.`,
    ``,
    blocks,
  ].join('\n');
}

/**
 * Parse batch translation output back into a map of item.id -> translatedText.
 * Supports [[N]] markers (primary), legacy <t id="N"> tags, and line-by-line fallback.
 */
export function parseBatchTranslationOutput(
  rawOutput: string,
  items: { id: string; text: string }[],
): Map<string, string> {
  const result = new Map<string, string>();
  const cleaned = stripModelBoilerplate(rawOutput);

  // Primary strategy: match [[N]] ... up to next [[M]] or end of string
  const markerRegex = /\[\[(\d+)\]\]\s*([\s\S]*?)(?=(?:\n\s*\[\[\d+\]\]|\[\[\d+\]\]|$))/g;
  let match: RegExpExecArray | null;
  while ((match = markerRegex.exec(cleaned)) !== null) {
    const idx = Number(match[1]);
    const content = match[2].replace(/\[\[\/\d+\]\]/g, '').trim();
    if (!Number.isNaN(idx) && idx >= 0 && idx < items.length && content) {
      result.set(items[idx].id, content);
    }
  }

  if (result.size > 0) {
    return result;
  }

  // Fallback 1: XML <t id="N">...</t> or <s id="N">...</s>
  const tagRegex = /<[ts]\s+id=["']?(\d+)["']?\s*>([\s\S]*?)<\/[ts]>/gi;
  while ((match = tagRegex.exec(cleaned)) !== null) {
    const idx = Number(match[1]);
    const content = match[2].trim();
    if (!Number.isNaN(idx) && idx >= 0 && idx < items.length && content) {
      result.set(items[idx].id, content);
    }
  }

  if (result.size > 0) {
    return result;
  }

  // Fallback 2: single item
  if (items.length === 1 && cleaned) {
    result.set(items[0].id, cleaned);
    return result;
  }

  // Fallback 3: split by non-empty lines if line count matches item count
  const lines = cleaned
    .split(/\n+/)
    .map((l) => l.replace(/^(?:\[\d+\]|\d+[\.\)])\s*/, '').trim())
    .filter(Boolean);

  if (lines.length === items.length) {
    items.forEach((item, idx) => {
      result.set(item.id, lines[idx]);
    });
  }

  return result;
}

/**
 * Strips accidental outer markdown fences or echoed <translation> tags from single responses.
 */
export function stripModelBoilerplate(text: string): string {
  let out = text.trim();
  // Remove wrapping code fence if the model wrapped the entire response
  const fenceMatch = out.match(/^```(?:text|markdown|xml)?\n([\s\S]*?)\n```$/i);
  if (fenceMatch) {
    out = fenceMatch[1].trim();
  }
  // Remove accidental <translation>...</translation> wrapper
  const tagMatch = out.match(/^<(?:translation|output|result)>([\s\S]*?)<\/(?:translation|output|result)>$/i);
  if (tagMatch) {
    out = tagMatch[1].trim();
  }
  return out;
}
