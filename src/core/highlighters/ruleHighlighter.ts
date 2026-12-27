import type { Chapter, Flashcard, Highlight, HighlightDensity } from '../domain/types';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const PATTERN_HIGH: RegExp[] = [
  /(?:是指|定义为|本质是|核心是|关键在于|原则是|特征是|目的在于|主要内容是|分为|包括|组成)[:：]?([^。；！？\n]{3,42})/g,
  /「([^」]{2,20})」/g,
  /“([^”]{2,20})”/g,
  /《([^》]{2,24})》/g,
];

const PATTERN_MEDIUM: RegExp[] = [
  /(?:是指|定义为|本质是|核心是|关键在于|原则是|包括|分为)[:：]?([^。；！？\n]{4,36})/g,
  /“([^”]{2,18})”/g,
];

const PATTERN_LOW: RegExp[] = [
  /(?:核心是|本质是|定义为|是指)[:：]?([^。；！？\n]{4,30})/g,
];

export interface HeuristicResult {
  structuredNoteMd: string;
  highlights: Highlight[];
  flashcards: Flashcard[];
}

/**
 * Zero-API deterministic organizer and Chinese exam-pattern highlighter.
 */
export function runOfflineRuleHighlight(
  bookId: string,
  chapter: Chapter,
  density: HighlightDensity,
  existingHighlights: Highlight[] = []
): HeuristicResult {
  const patterns = density === 'high' ? PATTERN_HIGH : density === 'medium' ? PATTERN_MEDIUM : PATTERN_LOW;
  const maxPerBlock = density === 'high' ? 4 : density === 'medium' ? 2 : 1;
  const highlights: Highlight[] = [...existingHighlights];
  const existingKeys = new Set(existingHighlights.map((h) => `${h.blockId}:${h.startOffset}-${h.endOffset}`));
  const noteLines: string[] = [`## ${chapter.title}`];
  const flashcards: Flashcard[] = [];

  const extractHighlightsFromText = (blockId: string, text: string, createCard: boolean): void => {
    let addedForBlock = 0;
    for (const rawRe of patterns) {
      if (addedForBlock >= maxPerBlock) break;
      const re = new RegExp(rawRe.source, 'g');
      let match: RegExpExecArray | null;
      while ((match = re.exec(text)) !== null && addedForBlock < maxPerBlock) {
        const span = (match[1] ?? match[0]).trim().replace(/[，、。；：]+$/, '');
        if (span.length < 2) continue;
        const startOffset = text.indexOf(span, match.index);
        if (startOffset < 0) continue;
        const endOffset = startOffset + span.length;
        const key = `${blockId}:${startOffset}-${endOffset}`;
        if (existingKeys.has(key)) continue;

        const overlaps = highlights.some(
          (h) => h.blockId === blockId && !(endOffset <= h.startOffset || startOffset >= h.endOffset)
        );
        if (overlaps) continue;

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
        addedForBlock++;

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
      }
    }
  };

  for (const blk of chapter.blocks) {
    if (blk.type === 'heading') {
      noteLines.push(`${'#'.repeat(Math.min(4, blk.level + 1))} ${blk.text}`);
      continue;
    }
    if (blk.type === 'list') {
      blk.items.slice(0, 8).forEach((item) => noteLines.push(`- ${item}`));
      continue;
    }
    if (blk.type === 'outline') {
      const walkOutline = (nodes: typeof blk.items, depth: number) => {
        for (const n of nodes) {
          const indent = '  '.repeat(depth);
          if (n.text) {
            noteLines.push(`${indent}- ${n.text}`);
            if (n.text.length >= 10) {
              extractHighlightsFromText(n.id, n.text, true);
            }
          }
          if (n.note) noteLines.push(`${indent}  注：${n.note}`);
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
    extractHighlightsFromText(blk.id, text, true);

    // Concise structured summary bullet for long paragraphs
    if (text.length >= 20) {
      const firstSentence = text.split(/[。！？]/)[0]?.trim() ?? text.slice(0, 60);
      noteLines.push(`- ${firstSentence}${firstSentence.length < text.length ? '。' : ''}`);
    }
  }

  return {
    structuredNoteMd: noteLines.join('\n'),
    highlights,
    flashcards,
  };
}
