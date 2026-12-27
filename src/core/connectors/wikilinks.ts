import type { Book, Chapter, OutlineNode } from '../domain/types';

export interface KnowledgeLinkTarget {
  /** Normalized display title (e.g. "整合社会工作") */
  title: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  /** Optional outline node ID to scroll/focus directly inside the chapter */
  nodeId?: string;
}

export interface KnowledgeSearchResult {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  nodeId?: string;
  title: string;
  snippet: string;
  matchType: 'book' | 'chapter' | 'heading' | 'node';
}

/**
 * Strip book/chapter prefix numbering like "第一章 " or "1.2 " so concept matching works cleanly.
 */
export function normalizeConceptTitle(raw: string): string {
  return raw
    .trim()
    .replace(/^第[一二三四五六七八九十百千万0-9]+[篇章节讲部分]\s*/g, '')
    .replace(/^[0-9]+(?:\.[0-9]+)*[、.\s-]+/, '')
    .replace(/\s*[·・•]\s*/g, ' ')
    .trim();
}

/**
 * Collect top-level & branch headings from outline nodes as linkable concept targets.
 */
function walkOutlineHeadings(
  nodes: OutlineNode[],
  bookId: string,
  bookTitle: string,
  chapterId: string,
  chapterTitle: string,
  depth: number,
  out: Map<string, KnowledgeLinkTarget>
) {
  if (depth > 2) return;
  for (const n of nodes) {
    const clean = n.text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, t: string, a?: string) => a ?? t).trim();
    const hasBranch = n.children.length > 0;
    if (hasBranch && clean.length >= 3 && clean.length <= 28 && !clean.includes('。')) {
      const key = clean.toLowerCase();
      if (!out.has(key)) {
        out.set(key, { title: clean, bookId, bookTitle, chapterId, chapterTitle, nodeId: n.id });
      }
      const stripped = normalizeConceptTitle(clean);
      if (stripped.length >= 3 && stripped.toLowerCase() !== key && !out.has(stripped.toLowerCase())) {
        out.set(stripped.toLowerCase(), { title: stripped, bookId, bookTitle, chapterId, chapterTitle, nodeId: n.id });
      }
    }
    if (hasBranch) {
      walkOutlineHeadings(n.children, bookId, bookTitle, chapterId, chapterTitle, depth + 1, out);
    }
  }
}

/**
 * Build a fast index of linkable concepts (chapter titles + parent outline branch titles)
 * across the user's entire library.
 */
export function buildKnowledgeLinkIndex(
  books: Book[],
  allChapters: Chapter[]
): Map<string, KnowledgeLinkTarget> {
  const bookMap = new Map(books.map((b) => [b.id, b.title]));
  const index = new Map<string, KnowledgeLinkTarget>();

  for (const ch of allChapters) {
    const bookTitle = bookMap.get(ch.bookId) ?? '未知笔记';
    const rawTitle = ch.title.trim();
    if (rawTitle.length >= 2) {
      index.set(rawTitle.toLowerCase(), {
        title: rawTitle,
        bookId: ch.bookId,
        bookTitle,
        chapterId: ch.id,
        chapterTitle: ch.title,
      });
      const stripped = normalizeConceptTitle(rawTitle);
      if (stripped.length >= 2 && stripped !== rawTitle) {
        index.set(stripped.toLowerCase(), {
          title: stripped,
          bookId: ch.bookId,
          bookTitle,
          chapterId: ch.id,
          chapterTitle: ch.title,
        });
      }
      // Also index suffix after middle dot e.g. "社会工作导论 · 整合社会工作"
      const parts = rawTitle.split(/[·・•]/).map((s) => s.trim()).filter((s) => s.length >= 3);
      for (const p of parts) {
        const pNorm = normalizeConceptTitle(p);
        if (pNorm.length >= 3 && !index.has(pNorm.toLowerCase())) {
          index.set(pNorm.toLowerCase(), {
            title: pNorm,
            bookId: ch.bookId,
            bookTitle,
            chapterId: ch.id,
            chapterTitle: ch.title,
          });
        }
      }
    }

    for (const blk of ch.blocks) {
      if (blk.type === 'outline') {
        walkOutlineHeadings(blk.items, ch.bookId, bookTitle, ch.id, ch.title, 0, index);
      }
    }
  }
  return index;
}

/**
 * Resolve an explicit [[target]] string to a matching knowledge target (exact first, then partial).
 */
export function resolveWikiLink(
  rawTarget: string,
  index: Map<string, KnowledgeLinkTarget>
): KnowledgeLinkTarget | null {
  const q = rawTarget.trim().toLowerCase();
  if (!q) return null;
  const exact = index.get(q);
  if (exact) return exact;
  const stripped = normalizeConceptTitle(rawTarget).toLowerCase();
  if (index.has(stripped)) return index.get(stripped)!;
  for (const [key, val] of index.entries()) {
    if (key.includes(q) || q.includes(key)) {
      if (Math.min(key.length, q.length) >= 3) return val;
    }
  }
  return null;
}

/**
 * Return sorted candidate concept phrases (length >= 4) suitable for subtle auto-linking
 * inside other notes without turning short common words into links.
 */
export function getAutoLinkTerms(
  index: Map<string, KnowledgeLinkTarget>,
  excludeChapterId?: string,
  maxTerms = 180
): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const target of index.values()) {
    if (excludeChapterId && target.chapterId === excludeChapterId && !target.nodeId) continue;
    const t = target.title.trim();
    if (t.length < 4 || t.length > 20) continue;
    if (/[，。！？；：]/.test(t)) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    terms.push(t);
  }
  // Longer phrases first so "整合社会工作" matches before "社会工作"
  terms.sort((a, b) => b.length - a.length);
  return terms.slice(0, maxTerms);
}

/**
 * Split a plain text segment into plain text and clickable auto-linked concept spans.
 */
export function splitTextWithAutoLinks(
  text: string,
  autoTerms: string[]
): Array<{ kind: 'text' | 'link'; value: string }> {
  if (!text || autoTerms.length === 0) return [{ kind: 'text', value: text }];
  // Fast pre-check: avoid regex if no term exists in text
  const hits: Array<{ start: number; end: number; value: string }> = [];
  for (const term of autoTerms) {
    let from = 0;
    while (from < text.length) {
      const pos = text.indexOf(term, from);
      if (pos < 0) break;
      const end = pos + term.length;
      if (!hits.some((h) => !(end <= h.start || pos >= h.end))) {
        hits.push({ start: pos, end, value: term });
      }
      from = end;
      if (hits.length >= 12) break;
    }
    if (hits.length >= 12) break;
  }
  if (hits.length === 0) return [{ kind: 'text', value: text }];
  hits.sort((a, b) => a.start - b.start);

  const out: Array<{ kind: 'text' | 'link'; value: string }> = [];
  let cursor = 0;
  for (const h of hits) {
    if (h.start > cursor) out.push({ kind: 'text', value: text.slice(cursor, h.start) });
    out.push({ kind: 'link', value: h.value });
    cursor = h.end;
  }
  if (cursor < text.length) out.push({ kind: 'text', value: text.slice(cursor) });
  return out;
}

/**
 * Instant global search across all books, chapters, and outline knowledge points.
 */
export function searchKnowledgeBase(
  query: string,
  books: Book[],
  allChapters: Chapter[],
  limit = 40
): KnowledgeSearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const bookMap = new Map(books.map((b) => [b.id, b.title]));
  const results: KnowledgeSearchResult[] = [];
  const push = (item: KnowledgeSearchResult) => {
    if (results.length < limit) results.push(item);
  };

  // 1) Matching books
  for (const b of books) {
    if (b.title.toLowerCase().includes(q)) {
      const firstCh = allChapters.find((c) => c.bookId === b.id);
      if (firstCh) {
        push({
          id: `book-${b.id}`,
          bookId: b.id,
          bookTitle: b.title,
          chapterId: firstCh.id,
          chapterTitle: firstCh.title,
          title: b.title,
          snippet: `共 ${b.chapterCount} 章 · 文档`,
          matchType: 'book',
        });
      }
    }
  }

  // 2) Matching chapters
  for (const ch of allChapters) {
    const bookTitle = bookMap.get(ch.bookId) ?? '未知笔记';
    if (ch.title.toLowerCase().includes(q)) {
      push({
        id: `ch-${ch.id}`,
        bookId: ch.bookId,
        bookTitle,
        chapterId: ch.id,
        chapterTitle: ch.title,
        title: ch.title,
        snippet: bookTitle,
        matchType: 'chapter',
      });
    }
  }

  // 3) Matching outline nodes (prioritize branch headings first)
  const walk = (nodes: OutlineNode[], ch: Chapter, bookTitle: string) => {
    for (const n of nodes) {
      if (results.length >= limit) return;
      const clean = n.text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, t: string, a?: string) => a ?? t).trim();
      const note = (n.note ?? '').trim();
      if (clean.toLowerCase().includes(q) || note.toLowerCase().includes(q)) {
        const snippetSrc = clean.toLowerCase().includes(q) ? clean : note;
        push({
          id: `node-${ch.id}-${n.id}`,
          bookId: ch.bookId,
          bookTitle,
          chapterId: ch.id,
          chapterTitle: ch.title,
          nodeId: n.id,
          title: clean.slice(0, 42) || '未命名节点',
          snippet: `${bookTitle} › ${ch.title} · ${snippetSrc.slice(0, 60)}`,
          matchType: n.children.length > 0 ? 'heading' : 'node',
        });
      }
      if (n.children.length > 0) walk(n.children, ch, bookTitle);
    }
  };

  for (const ch of allChapters) {
    if (results.length >= limit) break;
    const bookTitle = bookMap.get(ch.bookId) ?? '未知笔记';
    for (const blk of ch.blocks) {
      if (blk.type === 'outline') walk(blk.items, ch, bookTitle);
      else if (blk.type === 'paragraph' && blk.text.toLowerCase().includes(q)) {
        push({
          id: `blk-${ch.id}-${blk.id}`,
          bookId: ch.bookId,
          bookTitle,
          chapterId: ch.id,
          chapterTitle: ch.title,
          title: blk.text.slice(0, 42),
          snippet: `${bookTitle} › ${ch.title}`,
          matchType: 'node',
        });
      }
    }
  }

  return results;
}
