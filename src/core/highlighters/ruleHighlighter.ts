import type { Chapter, Flashcard, Highlight, HighlightDensity } from '../domain/types';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const PATTERN_HIGH: RegExp[] = [
  /(?:是指|定义为|本质是|核心是|关键在于|原则是|特征是|目的在于|主要内容是|分为|包括|组成|表现为|强调|属于)[:：]?([^。；！？\n]{3,42})/g,
  /「([^」]{2,22})」/g,
  /“([^”]{2,22})”/g,
  /《([^》]{2,26})》/g,
  /^[^：:\n]{2,16}[:：]([^。；！？\n]{3,48})/g,
];

const PATTERN_MEDIUM: RegExp[] = [
  /(?:是指|定义为|本质是|核心是|关键在于|原则是|特征是|包括|分为)[:：]?([^。；！？\n]{4,36})/g,
  /“([^”]{2,18})”/g,
  /^[^：:\n]{2,14}[:：]([^。；！？\n]{4,38})/g,
];

const PATTERN_LOW: RegExp[] = [
  /(?:核心是|本质是|定义为|是指|最本质特征)[:：]?([^。；！？\n]{4,30})/g,
];

export interface HeuristicResult {
  structuredNoteMd: string;
  highlights: Highlight[];
  flashcards: Flashcard[];
}

/**
 * Zero-API deterministic organizer and Chinese exam-pattern highlighter.
 * Strictly differentiates low (~8-12) / medium (~25-35) / high (~60-80) densities.
 */
export function runOfflineRuleHighlight(
  bookId: string,
  chapter: Chapter,
  density: HighlightDensity,
  existingHighlights: Highlight[] = []
): HeuristicResult {
  const patterns = density === 'high' ? PATTERN_HIGH : density === 'medium' ? PATTERN_MEDIUM : PATTERN_LOW;
  const maxPerBlock = density === 'high' ? 4 : density === 'medium' ? 2 : 1;
  const maxOutlineRuleHighlights = density === 'high' ? 80 : density === 'medium' ? 35 : 12;
  const maxOutlineDepthInNote = density === 'high' ? 5 : density === 'medium' ? 3 : 1;

  const highlights: Highlight[] = [...existingHighlights];
  const existingKeys = new Set(existingHighlights.map((h) => `${h.blockId}:${h.startOffset}-${h.endOffset}`));
  const noteLines: string[] = [`## ${chapter.title}`];
  const flashcards: Flashcard[] = [];
  let outlineRuleAdded = 0;

  const pushHighlight = (
    blockId: string,
    text: string,
    startOffset: number,
    endOffset: number,
    createCard: boolean
  ): boolean => {
    const span = text.slice(startOffset, endOffset).trim();
    if (span.length < 2) return false;
    const key = `${blockId}:${startOffset}-${endOffset}`;
    if (existingKeys.has(key)) return false;

    const overlaps = highlights.some(
      (h) => h.blockId === blockId && !(endOffset <= h.startOffset || startOffset >= h.endOffset)
    );
    if (overlaps) return false;

    existingKeys.add(key);
    const hl: Highlight = {
      id: uid('hl'),
      bookId,
      chapterId: chapter.id,
      blockId,
      text: span,
      startOffset,
      endOffset,
      source: 'rule',
      createdAt: Date.now(),
    };
    highlights.push(hl);

    if (createCard && flashcards.length < 120) {
      const maskedSentence = `${text.slice(0, startOffset)}【 ______ 】${text.slice(endOffset)}`;
      flashcards.push({
        id: uid('fc'),
        bookId,
        chapterId: chapter.id,
        highlightId: hl.id,
        kind: 'cloze',
        front: maskedSentence.length > 140 ? `${maskedSentence.slice(0, 140)}…` : maskedSentence,
        back: span,
        sourceExcerpt: text,
        stability: 1,
        difficulty: 5,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 0,
        lapses: 0,
        state: 'new',
        dueAt: Date.now(),
        createdAt: Date.now(),
      });
    }
    return true;
  };

  const extractHighlightsFromText = (blockId: string, text: string, createCard: boolean, isOutline = false): number => {
    let addedForBlock = 0;
    for (const rawRe of patterns) {
      if (addedForBlock >= maxPerBlock) break;
      if (isOutline && outlineRuleAdded >= maxOutlineRuleHighlights) break;
      const re = new RegExp(rawRe.source, 'g');
      let match: RegExpExecArray | null;
      while ((match = re.exec(text)) !== null && addedForBlock < maxPerBlock) {
        if (isOutline && outlineRuleAdded >= maxOutlineRuleHighlights) break;
        const span = (match[1] ?? match[0]).trim().replace(/[，、。；：]+$/, '');
        if (span.length < 2) continue;
        const startOffset = text.indexOf(span, match.index);
        if (startOffset < 0) continue;
        const endOffset = startOffset + span.length;
        if (pushHighlight(blockId, text, startOffset, endOffset, createCard)) {
          addedForBlock++;
          if (isOutline) outlineRuleAdded++;
        }
      }
    }

    if (
      isOutline &&
      addedForBlock === 0 &&
      outlineRuleAdded < maxOutlineRuleHighlights &&
      text.length >= 6 &&
      text.length <= 42
    ) {
      const isStrongConcept =
        density === 'high' ||
        (density === 'medium' && /[的与和及、]|性$|论$|法$|制$|原则|特征|功能|目标|定义|本质/.test(text));
      if (isStrongConcept) {
        const cleanEnd = text.replace(/[。；！？，、]+$/, '').length;
        if (cleanEnd >= 4 && pushHighlight(blockId, text, 0, cleanEnd, createCard)) {
          addedForBlock++;
          outlineRuleAdded++;
        }
      }
    }
    return addedForBlock;
  };

  for (const blk of chapter.blocks) {
    if (blk.type === 'heading') {
      noteLines.push(`${'#'.repeat(Math.min(4, blk.level + 1))} ${blk.text}`);
      continue;
    }
    if (blk.type === 'list') {
      const limit = density === 'high' ? blk.items.length : density === 'medium' ? 8 : 4;
      blk.items.slice(0, limit).forEach((item) => noteLines.push(`- ${item}`));
      continue;
    }
    if (blk.type === 'outline') {
      const walkOutline = (nodes: typeof blk.items, depth: number) => {
        for (const n of nodes) {
          const cleanText = n.text.trim();
          if (cleanText) {
            if (cleanText.length >= 8 || (density === 'high' && n.children.length === 0 && cleanText.length >= 4)) {
              extractHighlightsFromText(n.id, cleanText, true, true);
            }
            if (depth === 0 && n.children.length > 0) {
              noteLines.push('');
              noteLines.push(`### ${cleanText}`);
            } else if (depth <= maxOutlineDepthInNote) {
              const indent = '  '.repeat(Math.max(0, depth - 1));
              noteLines.push(`${indent}- ${cleanText}`);
              if (n.note && density !== 'low') {
                noteLines.push(`${indent}  注：${n.note}`);
              }
            }
          }
          if (n.children.length > 0) walkOutline(n.children, depth + 1);
        }
      };
      walkOutline(blk.items, 0);
      continue;
    }
    if (blk.type === 'table') {
      noteLines.push(`- 表格要点：${blk.headers.join(' / ')}（共 ${blk.rows.length} 行）`);
      continue;
    }
    if (blk.type === 'math') {
      noteLines.push(`- 公式：\`${blk.latex}\``);
      continue;
    }
    if (blk.type !== 'paragraph') continue;

    const text = blk.text;
    const added = extractHighlightsFromText(blk.id, text, true, false);

    if (added === 0 && density === 'high' && text.length >= 12) {
      const firstClause = text.split(/[。！？；]/)[0]?.trim() ?? '';
      if (firstClause.length >= 6 && firstClause.length <= 44) {
        const pos = text.indexOf(firstClause);
        if (pos >= 0) pushHighlight(blk.id, text, pos, pos + firstClause.length, true);
      }
    }

    if (text.length >= 18) {
      const sentences = text.split(/[。！？]/).map((s) => s.trim()).filter(Boolean);
      const summary =
        density === 'low'
          ? sentences[0]?.slice(0, 48) ?? text.slice(0, 48)
          : density === 'medium'
            ? sentences[0] ?? text.slice(0, 80)
            : sentences.slice(0, 2).join('。');
      if (summary) noteLines.push(`- ${summary}`);
    }
  }

  return {
    structuredNoteMd: noteLines.join('\n').trim(),
    highlights,
    flashcards,
  };
}
