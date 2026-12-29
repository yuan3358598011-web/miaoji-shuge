import type { Chapter, Highlight, OutlineNode, RichBlock, SourceOrigin } from '../domain/types';
import { bridgeFetch } from '../platform/nativeBridge';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function safeDecodeURIComponent(raw: string): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * Identify whether an imported document originates from Mubu (幕布) across
 * OPML, HTML, Markdown, or text-extracted PDF exports.
 */
export function detectMubuOrigin(rawContent: string, fileName = ''): boolean {
  if (/幕布|mubu/i.test(fileName)) return true;
  if (!rawContent) return false;
  return (
    /_mubu_text=|_mubu_note=/i.test(rawContent) ||
    /data-mubu|mubu\.com|outliner-content/i.test(rawContent) ||
    /class=["'][^"']*\b(highlight-(?:yellow|red|purple|blue|green|orange)|text-color-(?:red|purple|blue|green|yellow|orange)|node-mention|content-link)\b/i.test(rawContent)
  );
}

function isMubuHighlightElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase();
  if (tag === 'mark' || tag === 'b' || tag === 'strong') return true;
  const style = (el.getAttribute('style') ?? '').toLowerCase();
  const cls = (el.getAttribute('class') ?? '').toLowerCase();
  if (/background(-color)?\s*:/i.test(style) && !/transparent|none|#fff|rgb\(255,\s*255,\s*255\)/i.test(style)) {
    return true;
  }
  if (/color\s*:/i.test(style) && !/color\s*:\s*(#000|#111|#222|#333|black|inherit|rgb\(0,\s*0,\s*0\))/i.test(style)) {
    return true;
  }
  if (/(highlight-|text-color-|bold|color-|bold-hl)/i.test(cls)) {
    return true;
  }
  return false;
}

/**
 * Walk a decoded Mubu HTML fragment to produce plain text + exact highlight spans.
 */
function parseMubuRichFragment(
  encodedHtml: string,
  fallbackText: string
): { text: string; spans: Array<{ text: string; startOffset: number; endOffset: number }> } {
  const decoded = safeDecodeURIComponent(encodedHtml).trim();
  if (!decoded) {
    return { text: fallbackText.trim(), spans: [] };
  }

  const doc = new DOMParser().parseFromString(`<div>${decoded}</div>`, 'text/html');
  const root = doc.body.firstElementChild ?? doc.body;
  let fullText = '';
  const spans: Array<{ text: string; startOffset: number; endOffset: number }> = [];

  const walk = (node: Node, insideHighlight: boolean): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const val = node.nodeValue ?? '';
      if (!val) return;
      const start = fullText.length;
      fullText += val;
      if (insideHighlight) {
        const trimmed = val.trim();
        if (trimmed.length >= 2) {
          const lead = val.indexOf(trimmed);
          spans.push({
            text: trimmed,
            startOffset: start + lead,
            endOffset: start + lead + trimmed.length,
          });
        }
      }
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const nextHl = insideHighlight || isMubuHighlightElement(el);
    for (const child of Array.from(el.childNodes)) {
      walk(child, nextHl);
    }
  };

  walk(root, false);

  // Merge adjacent highlight spans produced by nested tags inside one highlighted phrase
  const merged: Array<{ text: string; startOffset: number; endOffset: number }> = [];
  for (const sp of spans) {
    const prev = merged[merged.length - 1];
    if (prev && sp.startOffset <= prev.endOffset) {
      prev.endOffset = Math.max(prev.endOffset, sp.endOffset);
      prev.text = fullText.slice(prev.startOffset, prev.endOffset).trim();
    } else {
      merged.push({ ...sp });
    }
  }

  const finalText = fullText || fallbackText.trim();
  return { text: finalText, spans: merged };
}

function decodeMubuNote(node: Element): string {
  const mubuNoteEncoded = node.getAttribute('_mubu_note') ?? '';
  if (mubuNoteEncoded.trim()) {
    const decoded = safeDecodeURIComponent(mubuNoteEncoded);
    const doc = new DOMParser().parseFromString(`<div>${decoded}</div>`, 'text/html');
    const plain = (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (plain) return plain;
  }
  return (node.getAttribute('_note') ?? '').trim();
}

export interface ParsedDocumentBundle {
  title: string;
  origin: SourceOrigin;
  tags: string[];
  chapters: Array<Omit<Chapter, 'bookId'>>;
  highlights: Array<Omit<Highlight, 'bookId'>>;
  embeddedBlobs: Array<{ id: string; name: string; mimeType: string; data: ArrayBuffer }>;
  isScannedNoTextLayer?: boolean;
}

/**
 * Parse Mubu (幕布) OPML export preserving full nested outline hierarchy,
 * decoded `_mubu_text` rich highlights (yellow/red/purple/bold/inline styles), and `_mubu_note`.
 */
export function parseMubuOpml(
  xmlText: string,
  fileName: string,
  options?: { splitDepth?: 1 | 2 }
): ParsedDocumentBundle {
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml');
  const titleNode = doc.querySelector('head > title');
  const docTitle = titleNode?.textContent?.trim() || fileName.replace(/\.(opml|xml)$/i, '');
  const bodyOutlines = Array.from(doc.querySelectorAll('body > outline'));
  const chapters: Array<Omit<Chapter, 'bookId'>> = [];
  const highlights: Array<Omit<Highlight, 'bookId'>> = [];

  if (bodyOutlines.length === 0) {
    return {
      title: docTitle,
      origin: 'mubu',
      tags: ['幕布'],
      chapters: [{
        id: uid('ch'),
        title: docTitle,
        order: 0,
        sourceFileName: fileName,
        sourceFormat: 'opml',
        blocks: [{ id: uid('blk'), type: 'paragraph', text: xmlText.trim().slice(0, 500) || '空白大纲' }],
        structuredNoteMd: '',
        createdAt: Date.now(),
      }],
      highlights: [],
      embeddedBlobs: [],
    };
  }

  const decodeMubuImagesCount = (el: Element): number => {
    const raw = el.getAttribute('_mubu_images') ?? '';
    if (!raw) return 0;
    try {
      const decoded = safeDecodeURIComponent(raw);
      const parsed = JSON.parse(decoded);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  };

  const buildNode = (el: Element, chapterId: string, mdLines: string[], depth: number): OutlineNode => {
    const nodeId = uid('on');
    const rawText = (el.getAttribute('text') ?? '').trim();
    const rawMubuText = el.getAttribute('_mubu_text') ?? '';
    const { text, spans } = parseMubuRichFragment(rawMubuText, rawText);
    const baseNote = decodeMubuNote(el);
    const imgCount = decodeMubuImagesCount(el);
    const imgHint = imgCount > 0 ? `[幕布图片 ${imgCount} 张：OPML 未内嵌原图，建议改用幕布 HTML 导出]` : '';
    const note = [baseNote, imgHint].filter(Boolean).join('\n');

    for (const sp of spans) {
      highlights.push({
        id: uid('hl'),
        chapterId,
        blockId: nodeId,
        text: sp.text,
        startOffset: sp.startOffset,
        endOffset: sp.endOffset,
        source: 'import',
        createdAt: Date.now(),
      });
    }

    const indent = '  '.repeat(depth);
    if (text) mdLines.push(`${indent}- ${text}`);
    if (note) mdLines.push(`${indent}  注：${note}`);

    const children: OutlineNode[] = [];
    for (const child of Array.from(el.children)) {
      if (child.tagName.toLowerCase() === 'outline') {
        children.push(buildNode(child, chapterId, mdLines, depth + 1));
      }
    }

    return {
      id: nodeId,
      text: text || rawText,
      ...(note ? { note } : {}),
      children,
    };
  };

  const chapterElements: Array<{ el: Element; prefix?: string }> = [];
  if (options?.splitDepth === 2) {
    for (const top of bodyOutlines) {
      const topName = (top.getAttribute('text') ?? '').trim();
      const subOutlines = Array.from(top.children).filter(
        (c) => c.tagName.toLowerCase() === 'outline'
      );
      if (subOutlines.length > 0) {
        subOutlines.forEach((sub) => chapterElements.push({ el: sub, prefix: topName }));
      } else {
        chapterElements.push({ el: top });
      }
    }
  } else {
    bodyOutlines.forEach((top) => chapterElements.push({ el: top }));
  }

  chapterElements.forEach(({ el: top, prefix }, idx) => {
    const chapterId = uid('ch');
    const rawHeading = (top.getAttribute('text') ?? `第 ${idx + 1} 节`).trim();
    const { text: parsedHeading, spans: headingSpans } = parseMubuRichFragment(
      top.getAttribute('_mubu_text') ?? '',
      rawHeading
    );
    const heading = prefix ? `${prefix} · ${parsedHeading}` : parsedHeading;
    const headingBlockId = uid('blk');
    for (const sp of headingSpans) {
      const offsetShift = prefix ? prefix.length + 3 : 0;
      highlights.push({
        id: uid('hl'),
        chapterId,
        blockId: headingBlockId,
        text: sp.text,
        startOffset: sp.startOffset + offsetShift,
        endOffset: sp.endOffset + offsetShift,
        source: 'import',
        createdAt: Date.now(),
      });
    }

    const note = decodeMubuNote(top);
    const mdLines: string[] = [`## ${heading}`];
    if (note) mdLines.push(note);

    const children: OutlineNode[] = [];
    for (const child of Array.from(top.children)) {
      if (child.tagName.toLowerCase() === 'outline') {
        children.push(buildNode(child, chapterId, mdLines, 0));
      }
    }

    const blocks: RichBlock[] = [{ id: headingBlockId, type: 'heading', level: 2, text: heading }];
    if (note) blocks.push({ id: uid('blk'), type: 'paragraph', text: note });
    if (children.length > 0) {
      blocks.push({ id: uid('blk'), type: 'outline', items: children });
    }

    chapters.push({
      id: chapterId,
      title: heading,
      order: idx,
      sourceFileName: fileName,
      sourceFormat: 'opml',
      blocks,
      structuredNoteMd: mdLines.join('\n'),
      createdAt: Date.now(),
    });
  });

  return {
    title: docTitle,
    origin: 'mubu',
    tags: ['幕布', '大纲'],
    chapters,
    highlights,
    embeddedBlobs: [],
  };
}

/**
 * Parse Mubu (幕布) or generic HTML export.
 * Inline color / background / <mark> / .highlight spans are converted directly into Highlights.
 */
export function parseMubuHtml(htmlText: string, fileName: string, origin: SourceOrigin = 'mubu'): ParsedDocumentBundle {
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const docTitle = doc.querySelector('title')?.textContent?.trim()
    || doc.querySelector('h1')?.textContent?.trim()
    || fileName.replace(/\.html?$/i, '');

  const isColoredSpan = (el: Element): boolean => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'mark') return true;
    const style = (el.getAttribute('style') ?? '').toLowerCase();
    const cls = (el.getAttribute('class') ?? '').toLowerCase();
    if (/background(-color)?\s*:/i.test(style) && !/transparent|none|#fff|rgb\(255,\s*255,\s*255\)/i.test(style)) {
      return true;
    }
    if (/color\s*:/i.test(style) && !/color\s*:\s*(#000|#111|#222|#333|black|inherit|rgb\(0,\s*0,\s*0\))/i.test(style)) {
      return true;
    }
    if (/(highlight|color-|bold-hl|text-red|text-yellow|text-orange|text-blue|text-green)/i.test(cls)) {
      return true;
    }
    return false;
  };

  const chapters: Array<Omit<Chapter, 'bookId'>> = [];
  const highlights: Array<Omit<Highlight, 'bookId'>> = [];
  let curBlocks: RichBlock[] = [];
  let curTitle = docTitle;
  let order = 0;

  const flushChapter = (): void => {
    if (curBlocks.length === 0) return;
    chapters.push({
      id: uid('ch'),
      title: curTitle,
      order: order++,
      sourceFileName: fileName,
      sourceFormat: 'html',
      blocks: curBlocks,
      structuredNoteMd: curBlocks
        .map((b) => {
          if (b.type === 'heading') return `${'#'.repeat(b.level)} ${b.text}`;
          if (b.type === 'paragraph') return b.text;
          if (b.type === 'list') return b.items.map((it) => `- ${it}`).join('\n');
          return '';
        })
        .filter(Boolean)
        .join('\n\n'),
      createdAt: Date.now(),
    });
    curBlocks = [];
  };

  const extractInlineHighlights = (el: Element, fullText: string, blockId: string, chapterIdPlaceholder: string): void => {
    const candidates = Array.from(el.querySelectorAll('mark, span, font, b, strong')).filter(isColoredSpan);
    const seen = new Set<string>();
    for (const c of candidates) {
      const spanText = (c.textContent ?? '').trim();
      if (spanText.length < 2 || seen.has(spanText)) continue;
      const start = fullText.indexOf(spanText);
      if (start < 0) continue;
      seen.add(spanText);
      highlights.push({
        id: uid('hl'),
        chapterId: chapterIdPlaceholder,
        blockId,
        text: spanText,
        startOffset: start,
        endOffset: start + spanText.length,
        source: 'import',
        createdAt: Date.now(),
      });
    }
  };

  const tempHighlightBucket: Array<{ chapterIndex: number; h: Omit<Highlight, 'bookId'> }> = [];

  const body = doc.body ?? doc.documentElement;
  const nodes = Array.from(body.querySelectorAll('h1, h2, h3, p, li, table'));
  const filteredNodes = nodes.filter((n) => {
    if (n.tagName.toLowerCase() === 'p' && n.closest('table, li')) return false;
    return true;
  });

  for (const el of filteredNodes) {
    const tag = el.tagName.toLowerCase();
    if (tag === 'h1' || tag === 'h2') {
      if (curBlocks.length > 0) flushChapter();
      const text = (el.textContent ?? '').trim();
      if (!text) continue;
      curTitle = text;
      curBlocks.push({ id: uid('blk'), type: 'heading', level: tag === 'h1' ? 1 : 2, text });
    } else if (tag === 'h3') {
      const text = (el.textContent ?? '').trim();
      if (text) curBlocks.push({ id: uid('blk'), type: 'heading', level: 3, text });
    } else if (tag === 'table') {
      const trs = Array.from(el.querySelectorAll('tr'));
      if (trs.length === 0) continue;
      const grid = trs.map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((cell) => (cell.textContent ?? '').trim())
      );
      const headers = grid[0] ?? [];
      const rows = grid.slice(1);
      curBlocks.push({ id: uid('blk'), type: 'table', headers, rows });
    } else {
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const blockId = uid('blk');
      curBlocks.push({ id: blockId, type: 'paragraph', text });
      const chIdx = order;
      const prevLen = highlights.length;
      extractInlineHighlights(el, text, blockId, `pending-${chIdx}`);
      while (highlights.length > prevLen) {
        const popped = highlights.pop();
        if (popped) tempHighlightBucket.push({ chapterIndex: chIdx, h: popped });
      }
    }
  }
  flushChapter();

  if (chapters.length === 0) {
    const fallbackText = (body.textContent ?? '').replace(/\s+/g, ' ').trim() || '空白文档';
    chapters.push({
      id: uid('ch'),
      title: docTitle,
      order: 0,
      sourceFileName: fileName,
      sourceFormat: 'html',
      blocks: [{ id: uid('blk'), type: 'paragraph', text: fallbackText }],
      structuredNoteMd: fallbackText,
      createdAt: Date.now(),
    });
  }

  for (const item of tempHighlightBucket) {
    const ch = chapters[item.chapterIndex] ?? chapters[0];
    if (ch) {
      highlights.push({ ...item.h, chapterId: ch.id });
    }
  }

  return {
    title: docTitle,
    origin,
    tags: origin === 'mubu' ? ['幕布'] : ['网页'],
    chapters,
    highlights,
    embeddedBlobs: [],
  };
}

/**
 * Pull Mubu document via share link or JWT token using native HTTP bridge (Android/HarmonyOS)
 * or optional user-configured CORS proxy on pure Web.
 */
export async function fetchMubuByShareOrToken(params: {
  shareUrl?: string;
  token?: string;
  proxyBase?: string;
}): Promise<ParsedDocumentBundle> {
  const rawShare = (params.shareUrl ?? '').trim();
  if (!rawShare) throw new Error('请输入幕布分享链接或文档 ID');
  const idMatch = rawShare.match(/(?:doc\/|docId=|\/)([A-Za-z0-9_-]{6,})/);
  const docId = idMatch?.[1] ?? rawShare;
  const endpoint = `https://api2.mubu.com/v3/api/document/share/get?shareId=${encodeURIComponent(docId)}`;
  const targetUrl = params.proxyBase ? `${params.proxyBase.replace(/\/+$/, '')}?url=${encodeURIComponent(endpoint)}` : endpoint;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (params.token) headers['jwt-token'] = params.token;

  const res = await bridgeFetch({ url: targetUrl, method: 'GET', headers, timeoutMs: 12000 });
  if (!res.ok) {
    throw new Error(`幕布拉取失败（HTTP ${res.status}）。网页端如遇跨域限制，请使用导出 HTML/OPML 导入或填写本地代理。`);
  }
  const json = JSON.parse(res.body) as { data?: { name?: string; definition?: string } };
  const name = json.data?.name ?? `幕布文档_${docId.slice(0, 6)}`;
  const def = json.data?.definition ? JSON.parse(json.data.definition) : { nodes: [] };
  const nodes = (def.nodes ?? []) as Array<{ text?: string; note?: string; children?: unknown[] }>;
  const htmlParts: string[] = [`<h1>${name}</h1>`];
  const walk = (arr: Array<{ text?: string; note?: string; children?: unknown[] }>): void => {
    for (const n of arr) {
      if (n.text) htmlParts.push(`<p>${n.text}</p>`);
      if (n.note) htmlParts.push(`<p>注：${n.note}</p>`);
      if (Array.isArray(n.children)) walk(n.children as Array<{ text?: string; note?: string; children?: unknown[] }>);
    }
  };
  walk(nodes);
  return parseMubuHtml(htmlParts.join('\n'), `${name}.html`, 'mubu');
}
