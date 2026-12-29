import type { Chapter, Flashcard, Highlight, OutlineNode, RichBlock } from '../domain/types';
import { extractEditableOutlineFromMarkdown } from '../connectors/outlineTree';
import { stripInlineFormatting } from '../../components/reader/RichTextInline';

export const CLOZE_BLANK = '【 ____ 】';

const CIRCLED_NUMBERS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';

export function formatClozeIndex(zeroBasedIndex: number): string {
  if (zeroBasedIndex >= 0 && zeroBasedIndex < CIRCLED_NUMBERS.length) {
    return CIRCLED_NUMBERS[zeroBasedIndex];
  }
  return `${zeroBasedIndex + 1}.`;
}

export function formatClozeBackAnswers(answers: string[]): string {
  const cleaned = answers.map((a) => a.trim()).filter(Boolean);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0];
  return cleaned.map((ans, idx) => `${formatClozeIndex(idx)} ${ans}`).join('\n');
}

export function parseClozeBackAnswers(back: string): string[] {
  const trimmed = back.trim();
  if (!trimmed) return [];
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line) => line.replace(/^(?:[①-⑳]|\d+\.)\s*/, '').trim()).filter(Boolean);
}

export interface SentenceClozeResult {
  sentence: string;
  front: string;
  back: string;
  sourceExcerpt: string;
}

function isSentenceEndChar(text: string, index: number): boolean {
  const ch = text[index];
  if (ch === '。' || ch === '！' || ch === '？' || ch === '；' || ch === '\n') {
    return true;
  }
  if (ch === '.' || ch === '!' || ch === '?') {
    const next = text[index + 1];
    return next === undefined || /\s/.test(next);
  }
  return false;
}

/**
 * Extracts the surrounding sentence for a clean-text selection [selStart, selEnd],
 * trims surrounding whitespace while keeping offsets exact, and replaces the
 * selected phrase with `【 ____ 】`.
 */
export function extractSentenceAroundSelection(
  cleanText: string,
  selStart: number,
  selEnd: number
): SentenceClozeResult {
  const len = cleanText.length;
  const safeStart = Math.max(0, Math.min(selStart, len));
  const safeEnd = Math.max(safeStart, Math.min(selEnd, len));

  let rawStart = 0;
  for (let i = safeStart - 1; i >= 0; i -= 1) {
    if (isSentenceEndChar(cleanText, i)) {
      rawStart = i + 1;
      break;
    }
  }

  let rawEnd = len;
  for (let j = safeEnd; j < len; j += 1) {
    const ch = cleanText[j];
    if (ch === '\n') {
      rawEnd = j;
      break;
    }
    if (isSentenceEndChar(cleanText, j)) {
      rawEnd = j + 1;
      break;
    }
  }

  const rawSentence = cleanText.slice(rawStart, rawEnd);
  const leadingWs = rawSentence.length - rawSentence.trimStart().length;
  const trailingWs = rawSentence.length - rawSentence.trimEnd().length;
  const sentenceStart = rawStart + leadingWs;
  const sentenceEnd = Math.max(sentenceStart, rawEnd - trailingWs);
  const sentence = cleanText.slice(sentenceStart, sentenceEnd);

  const rawSel = cleanText.slice(safeStart, safeEnd);
  let adjStart = safeStart;
  let adjEnd = safeEnd;
  if (rawSel.trim().length > 0) {
    const selLead = rawSel.length - rawSel.trimStart().length;
    const selTrail = rawSel.length - rawSel.trimEnd().length;
    adjStart = safeStart + selLead;
    adjEnd = safeEnd - selTrail;
  }

  const relStart = Math.max(0, Math.min(sentence.length, adjStart - sentenceStart));
  const relEnd = Math.max(relStart, Math.min(sentence.length, adjEnd - sentenceStart));
  const back = sentence.slice(relStart, relEnd);
  const front = `${sentence.slice(0, relStart)}${CLOZE_BLANK}${sentence.slice(relEnd)}`;

  return {
    sentence,
    front,
    back,
    sourceExcerpt: sentence,
  };
}

export interface InlineHighlightSpan {
  start: number;
  end: number;
  text: string;
}

const INLINE_TOKEN_RE =
  /(\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|==([^=\n]+)==|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|<u>([\s\S]*?)<\/u>|`([^`\n]+)`|<span class="(fmt-[a-z0-9-\s]+)">([\s\S]*?)<\/span>|<mark class="(fmt-[a-z0-9-\s]+)">([\s\S]*?)<\/mark>|\*([^*\n]+)\*)/g;

const HIGHLIGHT_CLASS_RE = /\bfmt-hl(?:-(?:amber|teal|crimson|slate))?\b/;

/**
 * Extracts all inline highlight spans (`==...==` and
 * `<span class="fmt-hl-(?:amber|teal|crimson|slate)">...</span>`) with their
 * exact clean-text offsets (`start`, `end`, `text`) in the stripped clean text.
 */
export function extractInlineHighlightSpans(markdown: string): InlineHighlightSpan[] {
  if (!markdown) return [];

  let cleanBuf = '';
  const spans: InlineHighlightSpan[] = [];

  const walk = (input: string) => {
    const re = new RegExp(INLINE_TOKEN_RE.source, 'g');
    let cursor = 0;
    let m: RegExpExecArray | null;

    while ((m = re.exec(input)) !== null) {
      if (m.index > cursor) {
        cleanBuf += input.slice(cursor, m.index);
      }

      if (m[2] !== undefined) {
        // [[target|alias]]
        cleanBuf += m[3] ?? m[2];
      } else if (m[4] !== undefined && m[5] !== undefined) {
        // [label](https://...)
        walk(m[4]);
      } else if (m[6] !== undefined) {
        // ==highlight==
        const start = cleanBuf.length;
        walk(m[6]);
        const end = cleanBuf.length;
        const text = cleanBuf.slice(start, end);
        if (text.trim().length > 0) {
          spans.push({ start, end, text });
        }
      } else if (m[7] !== undefined) {
        // **bold**
        walk(m[7]);
      } else if (m[8] !== undefined) {
        // ~~strike~~
        walk(m[8]);
      } else if (m[9] !== undefined) {
        // <u>underline</u>
        walk(m[9]);
      } else if (m[10] !== undefined) {
        // `code`
        cleanBuf += m[10];
      } else if (m[11] !== undefined && m[12] !== undefined) {
        // <span class="fmt-...">inner</span>
        const cls = m[11];
        if (HIGHLIGHT_CLASS_RE.test(cls)) {
          const start = cleanBuf.length;
          walk(m[12]);
          const end = cleanBuf.length;
          const text = cleanBuf.slice(start, end);
          if (text.trim().length > 0) {
            spans.push({ start, end, text });
          }
        } else {
          walk(m[12]);
        }
      } else if (m[13] !== undefined && m[14] !== undefined) {
        // <mark class="fmt-...">inner</mark>
        const cls = m[13];
        if (HIGHLIGHT_CLASS_RE.test(cls)) {
          const start = cleanBuf.length;
          walk(m[14]);
          const end = cleanBuf.length;
          const text = cleanBuf.slice(start, end);
          if (text.trim().length > 0) {
            spans.push({ start, end, text });
          }
        } else {
          walk(m[14]);
        }
      } else if (m[15] !== undefined) {
        // *italic*
        walk(m[15]);
      }

      cursor = m.index + m[0].length;
    }

    if (cursor < input.length) {
      cleanBuf += input.slice(cursor);
    }
  };

  walk(markdown);
  return spans;
}

export interface MultiClozeResult {
  front: string;
  back: string;
  sourceExcerpt: string;
  blankCount: number;
}

/**
 * Merges multiple highlight spans in a single paragraph/node into one unified
 * multi-cloze flashcard (`【 ____ 】` blanks + single answer or ①/②/③ numbered list).
 */
export function buildMultiClozeCard(
  cleanText: string,
  spans: Array<{ text: string; start?: number; end?: number }>
): MultiClozeResult {
  if (!cleanText || spans.length === 0) {
    return {
      front: cleanText,
      back: '',
      sourceExcerpt: cleanText,
      blankCount: 0,
    };
  }

  const candidates: InlineHighlightSpan[] = [];

  for (const s of spans) {
    const rawText = s.text;
    const trimmed = rawText.trim();
    if (!trimmed) continue;

    let start = s.start;
    let end = s.end;

    const hasValidOffsets =
      typeof start === 'number' &&
      typeof end === 'number' &&
      start >= 0 &&
      end <= cleanText.length &&
      end > start &&
      cleanText.slice(start, end).trim() === trimmed;

    if (hasValidOffsets && start !== undefined && end !== undefined) {
      const slice = cleanText.slice(start, end);
      const lead = slice.length - slice.trimStart().length;
      const trail = slice.length - slice.trimEnd().length;
      candidates.push({
        start: start + lead,
        end: end - trail,
        text: trimmed,
      });
      continue;
    }

    // Locate text in cleanText; if exact match at first occurrence is already present, find next unused occurrence
    let searchFrom = 0;
    let foundIdx = -1;
    while (searchFrom <= cleanText.length) {
      const idx = cleanText.indexOf(trimmed, searchFrom);
      if (idx < 0) break;
      const candEnd = idx + trimmed.length;
      const alreadyExists = candidates.some((c) => c.start === idx && c.end === candEnd);
      if (!alreadyExists) {
        foundIdx = idx;
        break;
      }
      searchFrom = idx + 1;
    }

    if (foundIdx >= 0) {
      candidates.push({
        start: foundIdx,
        end: foundIdx + trimmed.length,
        text: trimmed,
      });
    }
  }

  candidates.sort((a, b) => a.start - b.start || b.end - a.end);

  const resolved: InlineHighlightSpan[] = [];
  for (const cand of candidates) {
    const prev = resolved[resolved.length - 1];
    if (prev && cand.start < prev.end) {
      continue;
    }
    resolved.push(cand);
  }

  if (resolved.length === 0) {
    return {
      front: cleanText,
      back: '',
      sourceExcerpt: cleanText,
      blankCount: 0,
    };
  }

  let front = '';
  let cursor = 0;
  for (const r of resolved) {
    front += cleanText.slice(cursor, r.start) + CLOZE_BLANK;
    cursor = r.end;
  }
  front += cleanText.slice(cursor);

  const back = formatClozeBackAnswers(resolved.map((r) => r.text));

  return {
    front,
    back,
    sourceExcerpt: cleanText,
    blankCount: resolved.length,
  };
}

function findOutlineNodeText(nodes: OutlineNode[], blockId: string): string | null {
  for (const node of nodes) {
    if (node.id === blockId) {
      return stripInlineFormatting(node.text);
    }
    if (node.children.length > 0) {
      const childHit = findOutlineNodeText(node.children, blockId);
      if (childHit !== null) return childHit;
    }
  }
  return null;
}

function findBlockCleanTextForHighlight(
  chapter: Chapter,
  blockId: string,
  highlightText: string
): string | null {
  const needle = highlightText.trim();

  for (const blk of chapter.blocks) {
    if (blk.id === blockId) {
      if (blk.type === 'paragraph' || blk.type === 'heading') {
        return stripInlineFormatting(blk.text);
      }
      if (blk.type === 'list') {
        const hit = blk.items.find((item) => stripInlineFormatting(item).includes(needle));
        return stripInlineFormatting(hit ?? blk.items.join('\n'));
      }
      if (blk.type === 'table') {
        for (const row of blk.rows) {
          const joined = row.join(' / ');
          if (joined.includes(needle)) return joined;
        }
        return blk.headers.join(' / ');
      }
    }
    if (blk.type === 'outline') {
      const found = findOutlineNodeText(blk.items, blockId);
      if (found !== null) return found;
    }
  }

  if (chapter.structuredNoteMd.trim()) {
    const noteNodes = extractEditableOutlineFromMarkdown(chapter.structuredNoteMd, chapter.id);
    const noteHit = findOutlineNodeText(noteNodes, blockId);
    if (noteHit !== null) return noteHit;
  }

  // Fallback: search any block containing the highlight text
  const searchBlocks = (blocks: RichBlock[]): string | null => {
    for (const blk of blocks) {
      if (blk.type === 'paragraph' || blk.type === 'heading') {
        const clean = stripInlineFormatting(blk.text);
        if (clean.includes(needle)) return clean;
      } else if (blk.type === 'outline') {
        const stack = [...blk.items];
        while (stack.length > 0) {
          const n = stack.shift()!;
          const clean = stripInlineFormatting(n.text);
          if (clean.includes(needle)) return clean;
          stack.push(...n.children);
        }
      }
    }
    return null;
  };

  return searchBlocks(chapter.blocks);
}

/**
 * Generates due cloze Flashcards for any chapter Highlights (`import`, `manual`, `ai`, `rule`)
 * that are not yet backed by an existing card (matched by `highlightId` or identical answer text).
 */
export function buildFlashcardsForUncoveredHighlights(
  bookId: string,
  chapter: Chapter,
  chapterHighlights: Highlight[],
  existingCards: Flashcard[]
): Flashcard[] {
  const coveredHighlightIds = new Set<string>();
  const coveredBacks = new Set<string>();

  for (const fc of existingCards) {
    if (fc.highlightId) coveredHighlightIds.add(fc.highlightId);
    if (fc.chapterId === chapter.id) {
      const b = fc.back.trim();
      if (b) coveredBacks.add(b);
    }
  }

  const now = Date.now();
  const created: Flashcard[] = [];

  for (let i = 0; i < chapterHighlights.length; i += 1) {
    const hl = chapterHighlights[i];
    const backTrimmed = hl.text.trim();
    if (!backTrimmed) continue;
    if (coveredHighlightIds.has(hl.id) || coveredBacks.has(backTrimmed)) {
      continue;
    }

    const blockClean = findBlockCleanTextForHighlight(chapter, hl.blockId, backTrimmed);
    let front: string;
    let back = backTrimmed;
    let sourceExcerpt: string | undefined = blockClean ?? undefined;

    if (blockClean) {
      let start = -1;
      let end = -1;
      if (
        hl.startOffset >= 0 &&
        hl.endOffset <= blockClean.length &&
        hl.endOffset > hl.startOffset &&
        blockClean.slice(hl.startOffset, hl.endOffset).trim() === backTrimmed
      ) {
        start = hl.startOffset;
        end = hl.endOffset;
      } else {
        const idx = blockClean.indexOf(backTrimmed);
        if (idx >= 0) {
          start = idx;
          end = idx + backTrimmed.length;
        }
      }

      if (start >= 0 && end > start) {
        const extracted = extractSentenceAroundSelection(blockClean, start, end);
        front = extracted.front;
        back = extracted.back || backTrimmed;
        sourceExcerpt = extracted.sourceExcerpt;
      } else {
        front = `请回忆「${chapter.title}」核心重点：${CLOZE_BLANK}`;
      }
    } else {
      front = `请回忆「${chapter.title}」核心重点：${CLOZE_BLANK}`;
      sourceExcerpt = backTrimmed;
    }

    coveredHighlightIds.add(hl.id);
    coveredBacks.add(back.trim());

    created.push({
      id: `fc-hl-${now.toString(36)}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      bookId,
      chapterId: chapter.id,
      highlightId: hl.id,
      kind: 'cloze',
      front,
      back,
      sourceExcerpt,
      stability: 1,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      state: 'new',
      dueAt: now,
      createdAt: now,
    });
  }

  return created;
}
