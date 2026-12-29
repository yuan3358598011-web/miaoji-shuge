import JSZip from 'jszip';
import mammoth from 'mammoth';
import type { Chapter, RichBlock, SourceFormat } from '../domain/types';
import { parseMubuHtml, parseMubuOpml, type ParsedDocumentBundle } from '../connectors/mubuConnector';
import { parseObsidianMarkdown } from '../connectors/obsidianConnector';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function detectSourceFormat(fileName: string): SourceFormat | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.pptx')) return 'pptx';
  if (lower.endsWith('.epub')) return 'epub';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
  if (lower.endsWith('.txt')) return 'txt';
  if (lower.endsWith('.opml') || lower.endsWith('.xml')) return 'opml';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  return null;
}

/**
 * Split plain Chinese/English text into structured chapters using heading regex heuristics.
 */
export function parsePlainText(text: string, fileName: string): ParsedDocumentBundle {
  const title = fileName.replace(/\.txt$/i, '');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const chapterRe = /^(?:第[一二三四五六七八九十百0-9]+[章节篇讲回部]|Chapter\s+\d+|[一二三四五六七八九十]+、|\d+\.\s+\S)/i;

  const chapters: Array<Omit<Chapter, 'bookId'>> = [];
  let curTitle = title;
  let curBlocks: RichBlock[] = [];
  let order = 0;

  const flush = (): void => {
    if (curBlocks.length === 0) return;
    chapters.push({
      id: uid('ch'),
      title: curTitle,
      order: order++,
      sourceFileName: fileName,
      sourceFormat: 'txt',
      blocks: curBlocks,
      structuredNoteMd: '',
      createdAt: Date.now(),
    });
    curBlocks = [];
  };

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.length <= 42 && chapterRe.test(trimmed)) {
      if (curBlocks.length > 0) flush();
      curTitle = trimmed;
      curBlocks.push({ id: uid('blk'), type: 'heading', level: 2, text: trimmed });
    } else {
      curBlocks.push({ id: uid('blk'), type: 'paragraph', text: trimmed });
    }
  }
  flush();

  if (chapters.length === 0) {
    chapters.push({
      id: uid('ch'),
      title,
      order: 0,
      sourceFileName: fileName,
      sourceFormat: 'txt',
      blocks: [{ id: uid('blk'), type: 'paragraph', text: text.trim() || '空白文本' }],
      structuredNoteMd: '',
      createdAt: Date.now(),
    });
  }

  return { title, origin: 'local', tags: ['文本'], chapters, highlights: [], embeddedBlobs: [] };
}

/**
 * Parse .docx via mammoth preserving 2D tables, headings, highlight formatting & embedded images.
 */
async function parseDocxBuffer(buf: ArrayBuffer, fileName: string): Promise<ParsedDocumentBundle> {
  const embeddedBlobs: ParsedDocumentBundle['embeddedBlobs'] = [];
  const result = await mammoth.convertToHtml(
    { arrayBuffer: buf },
    {
      convertImage: mammoth.images.imgElement(async (img) => {
        const b64 = await img.read('base64');
        const mimeType = img.contentType || 'image/png';
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blobId = uid('img');
        embeddedBlobs.push({
          id: blobId,
          name: `${blobId}.${mimeType.split('/')[1] || 'png'}`,
          mimeType,
          data: bytes.buffer,
        });
        return { src: `blob-ref://${blobId}` };
      }),
    }
  );

  const parsed = parseMubuHtml(result.value, fileName, 'local');
  // Replace blob-ref images into rich image blocks
  const doc = new DOMParser().parseFromString(result.value, 'text/html');
  const imgs = Array.from(doc.querySelectorAll('img'));
  if (imgs.length > 0 && parsed.chapters[0]) {
    for (const img of imgs) {
      const src = img.getAttribute('src') ?? '';
      if (src.startsWith('blob-ref://')) {
        const blobId = src.replace('blob-ref://', '');
        parsed.chapters[0].blocks.push({
          id: uid('blk'),
          type: 'image',
          blobId,
          alt: img.getAttribute('alt') || '文档插图',
          maskedDefault: false,
        });
      }
    }
  }

  return {
    ...parsed,
    title: fileName.replace(/\.docx$/i, ''),
    tags: ['Word'],
    chapters: parsed.chapters.map((ch) => ({ ...ch, sourceFormat: 'docx' })),
    embeddedBlobs,
  };
}

/**
 * Parse .pptx offline using JSZip by extracting slides XML text runs and tables in order.
 */
export async function parsePptxBuffer(buf: ArrayBuffer, fileName: string): Promise<ParsedDocumentBundle> {
  const zip = await JSZip.loadAsync(buf);
  const slideNames = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });

  const chapters: Array<Omit<Chapter, 'bookId'>> = [];
  for (let i = 0; i < slideNames.length; i++) {
    const xml = await zip.file(slideNames[i])!.async('string');
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const paras: string[] = [];
    for (const p of Array.from(doc.getElementsByTagNameNS('*', 'p'))) {
      const texts = Array.from(p.getElementsByTagNameNS('*', 't')).map((t) => t.textContent ?? '');
      const line = texts.join('').trim();
      if (line) paras.push(line);
    }
    const slideTitle = paras[0] ? paras[0].slice(0, 32) : `第 ${i + 1} 页`;
    const blocks: RichBlock[] = [{ id: uid('blk'), type: 'heading', level: 2, text: `P${i + 1} ${slideTitle}` }];
    if (paras.length > 1) {
      blocks.push({ id: uid('blk'), type: 'list', ordered: false, items: paras.slice(1) });
    } else if (paras[0]) {
      blocks.push({ id: uid('blk'), type: 'paragraph', text: paras[0] });
    }
    chapters.push({
      id: uid('ch'),
      title: `P${i + 1} ${slideTitle}`,
      order: i,
      sourceFileName: fileName,
      sourceFormat: 'pptx',
      blocks,
      structuredNoteMd: paras.map((p, idx) => (idx === 0 ? `## ${p}` : `- ${p}`)).join('\n'),
      createdAt: Date.now(),
    });
  }

  return {
    title: fileName.replace(/\.pptx$/i, ''),
    origin: 'local',
    tags: ['PPT课件'],
    chapters: chapters.length > 0 ? chapters : [{
      id: uid('ch'),
      title: fileName.replace(/\.pptx$/i, ''),
      order: 0,
      sourceFileName: fileName,
      sourceFormat: 'pptx',
      blocks: [{ id: uid('blk'), type: 'paragraph', text: '未检测到可提取文字的幻灯片' }],
      structuredNoteMd: '',
      createdAt: Date.now(),
    }],
    highlights: [],
    embeddedBlobs: [],
  };
}

/**
 * Parse .epub offline using JSZip (container.xml -> .opf spine -> chapter XHTML).
 */
export async function parseEpubBuffer(buf: ArrayBuffer, fileName: string): Promise<ParsedDocumentBundle> {
  const zip = await JSZip.loadAsync(buf);
  const containerXml = await zip.file('META-INF/container.xml')?.async('string');
  if (!containerXml) throw new Error('无效的 EPUB：缺少 META-INF/container.xml');
  const cDoc = new DOMParser().parseFromString(containerXml, 'text/xml');
  const opfPath = cDoc.querySelector('rootfile')?.getAttribute('full-path');
  if (!opfPath) throw new Error('无效的 EPUB：未找到 OPF 清单');
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const opfXml = await zip.file(opfPath)?.async('string');
  if (!opfXml) throw new Error('无效的 EPUB：OPF 文件缺失');
  const opfDoc = new DOMParser().parseFromString(opfXml, 'text/xml');

  const bookTitle = opfDoc.getElementsByTagNameNS('*', 'title')[0]?.textContent?.trim()
    || fileName.replace(/\.epub$/i, '');

  const manifestMap = new Map<string, string>();
  for (const item of Array.from(opfDoc.querySelectorAll('manifest > item'))) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) manifestMap.set(id, opfDir + href);
  }

  const spineIds = Array.from(opfDoc.querySelectorAll('spine > itemref')).map((r) => r.getAttribute('idref') ?? '');
  const chapters: Array<Omit<Chapter, 'bookId'>> = [];

  for (let i = 0; i < spineIds.length; i++) {
    const path = manifestMap.get(spineIds[i]);
    if (!path) continue;
    const html = await zip.file(path)?.async('string');
    if (!html) continue;
    const parsed = parseMubuHtml(html, fileName, 'local');
    const combinedBlocks = parsed.chapters.flatMap((c) => c.blocks);
    if (combinedBlocks.length === 0) continue;
    const heading = parsed.chapters[0]?.title || `第 ${i + 1} 章`;
    chapters.push({
      id: uid('ch'),
      title: heading,
      order: i,
      sourceFileName: fileName,
      sourceFormat: 'epub',
      blocks: combinedBlocks,
      structuredNoteMd: '',
      createdAt: Date.now(),
    });
  }

  return {
    title: bookTitle,
    origin: 'local',
    tags: ['电子书'],
    chapters,
    highlights: [],
    embeddedBlobs: [],
  };
}

/**
 * Parse text-based .pdf offline using pdfjs-dist with local bundled worker.
 * Detects scanned image-only PDFs cleanly (`isScannedNoTextLayer: true`).
 */
async function parsePdfBuffer(buf: ArrayBuffer, fileName: string): Promise<ParsedDocumentBundle> {
  const pdfjs = await import('pdfjs-dist');
  try {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  } catch {
    // Fallback gracefully in environments without worker asset resolution
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buf.slice(0)) });
  const pdf = await loadingTask.promise;
  const maxPagesPerChapter = 8;
  const chapters: Array<Omit<Chapter, 'bookId'>> = [];
  let totalChars = 0;

  for (let start = 1; start <= pdf.numPages; start += maxPagesPerChapter) {
    const end = Math.min(pdf.numPages, start + maxPagesPerChapter - 1);
    const blocks: RichBlock[] = [];
    for (let pageNo = start; pageNo <= end; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const tc = await page.getTextContent();
      const lines = new Map<number, string[]>();
      for (const item of tc.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 6) * 6;
        const arr = lines.get(y) ?? [];
        arr.push(item.str);
        lines.set(y, arr);
      }
      const ordered = Array.from(lines.entries())
        .sort((a, b) => b[0] - a[0])
        .map(([, parts]) => parts.join(' ').replace(/\s+/g, ' ').trim())
        .filter(Boolean);

      if (ordered.length > 0) {
        blocks.push({ id: uid('blk'), type: 'heading', level: 3, text: `第 ${pageNo} 页` });
        const joined = ordered.join('\n');
        totalChars += joined.length;
        for (const para of ordered) {
          blocks.push({ id: uid('blk'), type: 'paragraph', text: para });
        }
      }
    }

    chapters.push({
      id: uid('ch'),
      title: pdf.numPages <= maxPagesPerChapter ? `全文（${start}-${end}页）` : `第 ${start}-${end} 页`,
      order: chapters.length,
      sourceFileName: fileName,
      sourceFormat: 'pdf',
      pdfPageRange: [start, end],
      blocks,
      structuredNoteMd: '',
      createdAt: Date.now(),
    });
  }

  const isScannedNoTextLayer = totalChars < 20;
  if (isScannedNoTextLayer) {
    chapters.splice(0, chapters.length, {
      id: uid('ch'),
      title: '扫描版 PDF（未检测到文字层）',
      order: 0,
      sourceFileName: fileName,
      sourceFormat: 'pdf',
      pdfPageRange: [1, pdf.numPages],
      isScannedNoTextLayer: true,
      blocks: [{
        id: uid('blk'),
        type: 'paragraph',
        text: '未在当前 PDF 中检测到可提取的文字层（可能是纯图片扫描件）。你可以点击右上角「原页对照」直接浏览原版页面，或在配置多模态 AI 接口后使用视觉识别提取文字。',
      }],
      structuredNoteMd: '',
      createdAt: Date.now(),
    });
  }

  return {
    title: fileName.replace(/\.pdf$/i, ''),
    origin: 'local',
    tags: ['PDF'],
    chapters,
    highlights: [],
    embeddedBlobs: [],
    isScannedNoTextLayer,
  };
}

export async function parseUploadedFile(file: File): Promise<ParsedDocumentBundle> {
  const format = detectSourceFormat(file.name);
  if (!format) {
    throw new Error(`暂不支持的文件格式：${file.name}`);
  }
  switch (format) {
    case 'md':
      return parseObsidianMarkdown(await file.text(), file.name);
    case 'txt':
      return parsePlainText(await file.text(), file.name);
    case 'opml': {
      const xml = await file.text();
      if (xml.length > 150_000) {
        await new Promise((resolve) => setTimeout(resolve, 16));
      }
      return parseMubuOpml(xml, file.name);
    }
    case 'html':
      return parseMubuHtml(await file.text(), file.name, 'mubu');
    case 'docx':
      return parseDocxBuffer(await file.arrayBuffer(), file.name);
    case 'pptx':
      return parsePptxBuffer(await file.arrayBuffer(), file.name);
    case 'epub':
      return parseEpubBuffer(await file.arrayBuffer(), file.name);
    case 'pdf':
      return parsePdfBuffer(await file.arrayBuffer(), file.name);
  }
}
