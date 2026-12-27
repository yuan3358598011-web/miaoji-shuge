import type { Book, Chapter, Flashcard, Highlight, RichBlock } from '../domain/types';
import { bridgeFetch } from '../platform/nativeBridge';
import type { ParsedDocumentBundle } from './mubuConnector';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Parse Obsidian / standard Markdown preserving YAML frontmatter tags, headings,
 * 2D tables, LaTeX math ($$...$$), ==highlights==, and [[wikilinks]].
 */
export function parseObsidianMarkdown(mdText: string, fileName: string): ParsedDocumentBundle {
  let content = mdText.replace(/\r\n/g, '\n');
  const tags: string[] = [];
  let title = fileName.replace(/\.(md|markdown)$/i, '');

  // Parse frontmatter
  if (content.startsWith('---\n')) {
    const endIdx = content.indexOf('\n---', 4);
    if (endIdx > 0) {
      const fm = content.slice(4, endIdx);
      const titleMatch = fm.match(/^title:\s*(.+)$/m);
      if (titleMatch?.[1]) title = titleMatch[1].trim().replace(/^["']|["']$/g, '');
      const tagInline = fm.match(/^tags:\s*\[([^\]]+)\]/m);
      if (tagInline?.[1]) {
        tags.push(...tagInline[1].split(',').map((s) => s.trim().replace(/^["'#]|["']$/g, '')).filter(Boolean));
      } else {
        const tagList = fm.match(/^tags:\s*\n((?:\s*-\s*.+\n?)+)/m);
        if (tagList?.[1]) {
          tags.push(
            ...tagList[1]
              .split('\n')
              .map((l) => l.replace(/^\s*-\s*/, '').replace(/^#/, '').trim())
              .filter(Boolean)
          );
        }
      }
      content = content.slice(endIdx + 4).trim();
    }
  }

  // Inline #hashtags
  const inlineTags = content.match(/(?:^|\s)#([\u4e00-\u9fa5A-Za-z0-9_-]{2,20})(?=\s|$)/g);
  if (inlineTags) {
    for (const raw of inlineTags) {
      const t = raw.trim().slice(1);
      if (t && !tags.includes(t)) tags.push(t);
    }
  }
  if (tags.length === 0) tags.push('Obsidian');

  const lines = content.split('\n');
  const chapters: Array<Omit<Chapter, 'bookId'>> = [];
  const highlights: Array<Omit<Highlight, 'bookId'>> = [];
  let curTitle = title;
  let curBlocks: RichBlock[] = [];
  let curMdLines: string[] = [];
  let order = 0;

  const extractObsidianHighlights = (rawLine: string, blockId: string, chapterPendingIdx: number): string => {
    // Strip wikilink alias [[target|label]] -> label
    const normalized = rawLine.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
    const hlRe = /==([^=\n]{2,120})==/g;
    let clean = '';
    let last = 0;
    let match: RegExpExecArray | null;
    while ((match = hlRe.exec(normalized)) !== null) {
      clean += normalized.slice(last, match.index);
      const startOffset = clean.length;
      const span = match[1].trim();
      clean += span;
      last = match.index + match[0].length;
      if (span) {
        highlights.push({
          id: uid('hl'),
          chapterId: `pending-${chapterPendingIdx}`,
          blockId,
          text: span,
          startOffset,
          endOffset: startOffset + span.length,
          source: 'import',
          createdAt: Date.now(),
        });
      }
    }
    clean += normalized.slice(last);
    return clean;
  };

  const flush = (): void => {
    if (curBlocks.length === 0) return;
    chapters.push({
      id: uid('ch'),
      title: curTitle,
      order: order++,
      sourceFileName: fileName,
      sourceFormat: 'md',
      blocks: curBlocks,
      structuredNoteMd: curMdLines.join('\n').trim(),
      createdAt: Date.now(),
    });
    curBlocks = [];
    curMdLines = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Block math $$ ... $$
    if (trimmed.startsWith('$$')) {
      let latex = trimmed.slice(2);
      if (latex.endsWith('$$') && latex.length > 2) {
        latex = latex.slice(0, -2).trim();
        i++;
      } else {
        i++;
        const buf: string[] = [];
        if (latex.trim()) buf.push(latex.trim());
        while (i < lines.length && !lines[i].trim().endsWith('$$')) {
          buf.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          const end = lines[i].trim().slice(0, -2).trim();
          if (end) buf.push(end);
          i++;
        }
        latex = buf.join('\n').trim();
      }
      curBlocks.push({ id: uid('blk'), type: 'math', latex, display: true });
      curMdLines.push(`$$\n${latex}\n$$`);
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length as 1 | 2 | 3 | 4;
      const headingText = hMatch[2].trim();
      if ((level === 1 || level === 2) && curBlocks.length > 0) {
        flush();
      }
      if (level <= 2) curTitle = headingText;
      const blkId = uid('blk');
      const cleaned = extractObsidianHighlights(headingText, blkId, order);
      curBlocks.push({ id: blkId, type: 'heading', level, text: cleaned });
      curMdLines.push(`${'#'.repeat(level)} ${cleaned}`);
      i++;
      continue;
    }

    // Markdown table
    if (trimmed.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const parseRow = (r: string) =>
        r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      curBlocks.push({ id: uid('blk'), type: 'table', headers, rows });
      curMdLines.push(`| ${headers.join(' | ')} |`);
      continue;
    }

    // Bullet / numbered list
    if (/^[-*+]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items: string[] = [];
      while (i < lines.length) {
        const lt = lines[i].trim();
        if (ordered ? /^\d+\.\s+/.test(lt) : /^[-*+]\s+/.test(lt)) {
          const itemText = lt.replace(ordered ? /^\d+\.\s+/ : /^[-*+]\s+/, '').trim();
          const cleaned = itemText.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1');
          items.push(cleaned);
          curMdLines.push(`${ordered ? '1.' : '-'} ${cleaned}`);
          i++;
        } else {
          break;
        }
      }
      curBlocks.push({ id: uid('blk'), type: 'list', ordered, items });
      continue;
    }

    // Paragraph (join contiguous non-special lines)
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('$$') &&
      !lines[i].trim().startsWith('|')
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    const blkId = uid('blk');
    const cleanText = extractObsidianHighlights(paraLines.join(' '), blkId, order);
    curBlocks.push({ id: blkId, type: 'paragraph', text: cleanText });
    curMdLines.push(cleanText);
  }
  flush();

  if (chapters.length === 0) {
    chapters.push({
      id: uid('ch'),
      title,
      order: 0,
      sourceFileName: fileName,
      sourceFormat: 'md',
      blocks: [{ id: uid('blk'), type: 'paragraph', text: content.trim() || '空白笔记' }],
      structuredNoteMd: content.trim(),
      createdAt: Date.now(),
    });
  }

  // Remap pending chapter IDs to generated chapter IDs
  const finalHighlights = highlights.map((h) => {
    const idx = Number(h.chapterId.replace('pending-', ''));
    const ch = chapters[idx] ?? chapters[0];
    return { ...h, chapterId: ch.id };
  });

  return {
    title,
    origin: 'obsidian',
    tags: Array.from(new Set(tags)),
    chapters,
    highlights: finalHighlights,
    embeddedBlobs: [],
  };
}

/**
 * Export a Book back into Obsidian-compatible Markdown with ==highlights== & flashcard callouts.
 */
export function exportBookToObsidianMarkdown(
  book: Book,
  chapters: Chapter[],
  highlights: Highlight[],
  flashcards: Flashcard[]
): string {
  const lines: string[] = [
    '---',
    `title: "${book.title}"`,
    `tags: [${book.tags.map((t) => `"${t}"`).join(', ')}]`,
    `exported_from: "妙记书阁"`,
    `updated: "${new Date(book.updatedAt).toISOString()}"`,
    '---',
    '',
    `# ${book.title}`,
    '',
  ];

  const sorted = [...chapters].sort((a, b) => a.order - b.order);
  for (const ch of sorted) {
    lines.push(`## ${ch.title}`, '');
    const chHighlights = highlights.filter((h) => h.chapterId === ch.id);
    for (const blk of ch.blocks) {
      if (blk.type === 'paragraph') {
        let text = blk.text;
        const blkHls = chHighlights
          .filter((h) => h.blockId === blk.id)
          .sort((a, b) => b.startOffset - a.startOffset);
        for (const h of blkHls) {
          if (h.startOffset >= 0 && h.endOffset <= text.length) {
            text = `${text.slice(0, h.startOffset)}==${text.slice(h.startOffset, h.endOffset)}==${text.slice(h.endOffset)}`;
          }
        }
        lines.push(text, '');
      } else if (blk.type === 'list') {
        blk.items.forEach((it) => lines.push(`${blk.ordered ? '1.' : '-'} ${it}`));
        lines.push('');
      } else if (blk.type === 'outline') {
        const writeOutline = (nodes: typeof blk.items, depth: number) => {
          for (const n of nodes) {
            let text = n.text;
            const nodeHls = chHighlights
              .filter((h) => h.blockId === n.id)
              .sort((a, b) => b.startOffset - a.startOffset);
            for (const h of nodeHls) {
              if (h.startOffset >= 0 && h.endOffset <= text.length) {
                text = `${text.slice(0, h.startOffset)}==${text.slice(h.startOffset, h.endOffset)}==${text.slice(h.endOffset)}`;
              }
            }
            const indent = '  '.repeat(depth);
            lines.push(`${indent}- ${text}`);
            if (n.note) lines.push(`${indent}  注：${n.note}`);
            if (n.children.length > 0) writeOutline(n.children, depth + 1);
          }
        };
        writeOutline(blk.items, 0);
        lines.push('');
      } else if (blk.type === 'table') {
        lines.push(`| ${blk.headers.join(' | ')} |`);
        lines.push(`| ${blk.headers.map(() => '---').join(' | ')} |`);
        blk.rows.forEach((r) => lines.push(`| ${r.join(' | ')} |`));
        lines.push('');
      } else if (blk.type === 'math') {
        lines.push('$$', blk.latex, '$$', '');
      }
    }

    const chCards = flashcards.filter((f) => f.chapterId === ch.id);
    if (chCards.length > 0) {
      lines.push('### 复习闪卡', '');
      for (const c of chCards) {
        lines.push(`> [!question] ${c.front}`);
        lines.push(`> ${c.back}`, '');
      }
    }
  }
  return lines.join('\n');
}

export async function testObsidianLocalRestApi(baseUrl: string, apiKey: string): Promise<{ ok: boolean; message: string }> {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  if (!cleanUrl) return { ok: false, message: '请填写 Obsidian Local REST API 地址' };
  try {
    const res = await bridgeFetch({
      url: `${cleanUrl}/`,
      method: 'GET',
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      timeoutMs: 6000,
    });
    return res.ok
      ? { ok: true, message: '已连接 Obsidian Local REST API' }
      : { ok: false, message: `连接异常（HTTP ${res.status}），请检查 API Key` };
  } catch (err) {
    return {
      ok: false,
      message: `无法访问 ${cleanUrl}（${err instanceof Error ? err.message : '请确认 Obsidian 插件已开启'}）`,
    };
  }
}

export async function pushNoteToObsidianRestApi(
  baseUrl: string,
  apiKey: string,
  vaultPath: string,
  markdown: string
): Promise<void> {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  const encoded = vaultPath.split('/').map(encodeURIComponent).join('/');
  const res = await bridgeFetch({
    url: `${cleanUrl}/vault/${encoded}`,
    method: 'PUT',
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: markdown,
    timeoutMs: 12000,
  });
  if (!res.ok) throw new Error(`推送至 Obsidian 失败（HTTP ${res.status}）`);
}
