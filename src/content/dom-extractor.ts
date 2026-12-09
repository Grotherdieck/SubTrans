const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'SVG',
  'CANVAS',
  'AUDIO',
  'VIDEO',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'VAR',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'BUTTON',
  'NAV',
  'FOOTER',
  'HEADER',
  'ASIDE',
  'MATH',
]);

const SEMANTIC_SELECTOR =
  'p, h1, h2, h3, h4, h5, h6, li, blockquote, figcaption, td, th, dt, dd';

const SPA_LEAF_SELECTOR = 'div, span, a, article';

const BLOCK_CHILD_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'UL',
  'OL',
  'BLOCKQUOTE',
  'TABLE',
  'TR',
  'TD',
  'TH',
  'DIV',
  'SECTION',
  'ARTICLE',
  'MAIN',
]);

export interface TranslatableBlock {
  id: string;
  element: HTMLElement;
  text: string;
}

/**
 * Determines whether a string contains meaningful human-readable text worth translating.
 */
export function isTranslatableText(raw: string): boolean {
  const text = raw.trim().replace(/\s+/g, ' ');
  if (text.length < 4) return false;

  // Skip pure URLs, emails, relative timestamps, or single code filenames/identifiers
  if (
    /^(https?:\/\/\S+|mailto:\S+|[\w.+-]+@[\w-]+\.[\w.-]+)$/i.test(text) ||
    /^\.?[a-zA-Z0-9_-]+\.[a-zA-Z0-9]{1,6}$/.test(text) ||
    /^\d+\s+(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s+ago$/i.test(text) ||
    /^(?:yesterday|just now|now)$/i.test(text)
  ) {
    return false;
  }

  // Skip pure numbers, dates, currency, punctuation, or symbols
  const withoutNoise = text.replace(/[\d\s.,:%$€£¥+\-*/=()[\]{}<>!?@#$^&_|~`'"\\\/—–·•]/g, '');
  if (withoutNoise.length < 2) return false;

  return true;
}

function hasSkippedAncestor(el: Element): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.getAttribute('translate') === 'no') return true;
    if (cur.getAttribute('contenteditable') === 'true') return true;
    if (
      cur.classList.contains('notranslate') ||
      cur.classList.contains('subtrans-injected') ||
      cur.classList.contains('react-directory-row') ||
      cur.id === 'subtrans-shadow-host'
    ) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function isElementVisible(el: HTMLElement): boolean {
  if (el.hidden) return false;
  if (
    el.classList.contains('sr-only') ||
    el.classList.contains('visually-hidden') ||
    el.getAttribute('aria-hidden') === 'true'
  ) {
    return false;
  }
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    if (style.clip === 'rect(0px, 0px, 0px, 0px)' || style.clipPath === 'inset(50%)') {
      return false;
    }
  }
  if (typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    // Skip 1px screen-reader elements in real browsers (happy-dom returns 0x0 for all elements)
    const hasLayoutEngine =
      typeof document !== 'undefined' &&
      document.body &&
      document.body.getBoundingClientRect().width > 0;
    if (hasLayoutEngine && (rect.width <= 2 || rect.height <= 2)) {
      return false;
    }
  }
  return true;
}

/**
 * Checks whether a block is already predominantly written in the target language
 * (e.g. skip Chinese paragraphs when translating a mixed page into zh-CN).
 */
export function isAlreadyInTargetLanguage(text: string, targetLanguage: string): boolean {
  const cleaned = text.replace(/\s+/g, '');
  if (!cleaned) return false;
  if (targetLanguage.startsWith('zh')) {
    const cjk = cleaned.match(/[\u4e00-\u9fff]/g) ?? [];
    return cjk.length / cleaned.length >= 0.35;
  }
  return false;
}

function hasDirectMeaningfulText(el: HTMLElement): boolean {
  let directText = '';
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      directText += node.textContent ?? '';
    }
  }
  const cleaned = directText.trim().replace(/\s+/g, ' ');
  if (cleaned.length < 6) return false;
  // For generic div/span/a in SPA apps, require either multi-word phrase or >= 12 chars
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  return wordCount >= 2 || cleaned.length >= 12;
}

/**
 * Extracts clean, non-overlapping readable text blocks from a DOM root.
 * Supports both semantic article tags (<p>, <h1>, <li>, <td>) and modern SPA leaf <div>/<span>/<a> nodes.
 */
export function extractTranslatableBlocks(
  root: ParentNode = document.body,
  targetLanguage?: string,
): TranslatableBlock[] {
  if (!root) return [];

  const selectedSet = new Set<HTMLElement>();
  const blocks: TranslatableBlock[] = [];
  let counter = 0;

  const hasSelectedAncestor = (el: HTMLElement): boolean => {
    let parent = el.parentElement;
    while (parent) {
      if (selectedSet.has(parent)) return true;
      parent = parent.parentElement;
    }
    return false;
  };

  // Pass 1: Semantic readable blocks
  const semanticCandidates = Array.from(root.querySelectorAll<HTMLElement>(SEMANTIC_SELECTOR));
  for (const el of semanticCandidates) {
    if (el.dataset.subtransProcessed === 'true') continue;
    if (hasSkippedAncestor(el)) continue;
    if (!isElementVisible(el)) continue;

    // Skip container elements (like <li> or <blockquote>) that contain nested semantic blocks
    const hasNestedBlock = Array.from(el.querySelectorAll(SEMANTIC_SELECTOR)).some(
      (child) => child !== el && isTranslatableText(child.textContent ?? ''),
    );
    if (hasNestedBlock) continue;
    if (hasSelectedAncestor(el)) continue;

    const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
    if (!isTranslatableText(text)) continue;
    if (targetLanguage && isAlreadyInTargetLanguage(text, targetLanguage)) continue;

    selectedSet.add(el);
    blocks.push({
      id: `blk-${counter++}`,
      element: el,
      text,
    });
  }

  // Pass 2: Modern SPA leaf text containers (div, span, a) not covered by Pass 1
  const spaCandidates = Array.from(root.querySelectorAll<HTMLElement>(SPA_LEAF_SELECTOR));
  for (const el of spaCandidates) {
    if (selectedSet.has(el) || el.dataset.subtransProcessed === 'true') continue;
    if (hasSkippedAncestor(el)) continue;
    if (!isElementVisible(el)) continue;
    if (hasSelectedAncestor(el)) continue;

    // Skip containers that hold block-level children
    const hasBlockChild = Array.from(el.children).some((c) => BLOCK_CHILD_TAGS.has(c.tagName));
    if (hasBlockChild) continue;

    if (!hasDirectMeaningfulText(el)) continue;

    const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
    if (!isTranslatableText(text)) continue;
    if (targetLanguage && isAlreadyInTargetLanguage(text, targetLanguage)) continue;

    selectedSet.add(el);
    blocks.push({
      id: `blk-${counter++}`,
      element: el,
      text,
    });
  }

  return blocks;
}

/**
 * Groups blocks into quota-efficient batches bounded by item count and total character budget.
 */
export function chunkBlocks<T extends { text: string }>(
  blocks: T[],
  maxItems = 8,
  maxChars = 1400,
): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let chars = 0;

  for (const block of blocks) {
    if (
      current.length > 0 &&
      (current.length >= maxItems || chars + block.text.length > maxChars)
    ) {
      batches.push(current);
      current = [];
      chars = 0;
    }
    current.push(block);
    chars += block.text.length;
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}
