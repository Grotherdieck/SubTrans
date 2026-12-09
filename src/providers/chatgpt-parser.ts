const FOOTER_CUT_REGEX =
  /\n*(?:ChatGPT can make mistakes|ChatGPT 可能会出错|ChatGPT 可能会犯错|Ask anything|Message ChatGPT|有问题，尽管问|询问任何问题|Temporary Chat|临时聊天|最新一条回复)[\s\S]*$/i;

const THINKING_LINE_REGEX =
  /^(?:正在思考(?:\.{0,3}|…)?|思考中(?:\.{0,3}|…)?|Thinking(?:\.{0,3}|…)?|Pro thinking|Reasoning|已思考[^\n]*|思考了[^\n]*|Thought for[^\n]*|Copy|Edit|复制|编辑|回答|Answer|ChatGPT\s*说[:：]?|ChatGPT\s*said[:：]?|最新一条回复|跳过|Skip|<\/?source>|---|""")$/i;

/**
 * Cleans ChatGPT UI chrome, disclaimers, and thinking indicators from extracted text.
 * Returns empty string if only thinking/chrome placeholders are present (meaning AI hasn't answered yet).
 */
export function cleanChatGPTText(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n/g, '\n').trim();

  // Cut trailing composer / disclaimer footer
  text = text.replace(FOOTER_CUT_REGEX, '').trim();

  // Remove leading/standalone thinking or UI chrome lines
  const lines = text.split('\n');
  const kept: string[] = [];
  let seenRealContent = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (seenRealContent) kept.push('');
      continue;
    }
    if (!seenRealContent && THINKING_LINE_REGEX.test(trimmed)) {
      continue;
    }
    if (/^(?:ChatGPT 可能会出错|ChatGPT 可能会犯错|ChatGPT can make mistakes|最新一条回复)/i.test(trimmed)) {
      break;
    }
    seenRealContent = true;
    kept.push(line);
  }

  return kept.join('\n').trim();
}

/**
 * Extracts text rendered after our latest submitted prompt, then cleans UI noise & thinking lines.
 * Anchors on lastIndexOf(firstLine) + indexOf(lastLine, start) so an identical translated line
 * (e.g. "[[11]] CSS 4.6%" -> "[[11]] CSS 4.6%") can NEVER hijack the anchor!
 */
export function extractReplyAfterPromptFromText(fullMainText: string, prompt: string): string {
  const full = fullMainText.trim();
  if (!full) return '';

  const promptLines = prompt
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^(?:---|"""|<\/?source>)$/.test(l));
  if (promptLines.length === 0) return '';

  const firstLine = promptLines[0];
  const lastLine = promptLines[promptLines.length - 1];

  const startIdx = full.lastIndexOf(firstLine);
  let endIdx = -1;
  if (startIdx !== -1) {
    endIdx = full.indexOf(lastLine, startIdx);
  }
  if (endIdx === -1) {
    endIdx = full.lastIndexOf(lastLine);
  }
  if (endIdx === -1) return '';

  const after = full.slice(endIdx + lastLine.length);
  return cleanChatGPTText(after);
}
