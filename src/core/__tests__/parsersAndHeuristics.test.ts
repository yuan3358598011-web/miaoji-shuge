import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { parseObsidianMarkdown, exportBookToObsidianMarkdown } from '../connectors/obsidianConnector';
import { detectMubuOrigin, parseMubuHtml, parseMubuOpml } from '../connectors/mubuConnector';
import {
  deleteOutlineNode,
  extractEditableOutlineFromMarkdown,
  indentOutlineNode,
  insertOutlineChild,
  insertOutlineSiblingAfter,
  maxOutlineDepth,
  outdentOutlineNode,
  parseStructuredNoteToSegments,
  serializeOutlineToMarkdown,
  splitMarkdownNoteWithTables,
  updateOutlineNodeNote,
} from '../connectors/outlineTree';
import { parseEpubBuffer, parsePptxBuffer } from '../parsers/documentParser';
import { runOfflineRuleHighlight } from '../highlighters/ruleHighlighter';
import { getFormatWrapper, wrapSelectionWithFormat } from '../../components/reader/RichTextInline';

describe('8-Format Parsers, Connectors & Offline Heuristics', () => {
  it('parses Obsidian markdown preserving ==highlights==, #tags, tables, and LaTeX math', () => {
    const md = `---
title: 信息论基础
tags: [数学, 考研]
---
# 第一章 香农熵
信息熵的核心是==不确定性的度量==，单位通常为比特。

| 符号 | 含义 |
| --- | --- |
| H(X) | 信息熵 |

$$
H(X) = -\\sum p_i \\log_2 p_i
$$
`;
    const parsed = parseObsidianMarkdown(md, 'entropy.md');
    expect(parsed.title).toBe('信息论基础');
    expect(parsed.origin).toBe('obsidian');
    expect(parsed.tags).toContain('数学');
    expect(parsed.highlights.map((h) => h.text)).toContain('不确定性的度量');
    const allBlocks = parsed.chapters.flatMap((c) => c.blocks);
    expect(allBlocks.some((b) => b.type === 'table')).toBe(true);
    expect(allBlocks.some((b) => b.type === 'math')).toBe(true);

    // Bidirectional Obsidian export restores ==highlights==
    const ch = { ...parsed.chapters[0], bookId: 'b1' };
    const hls = parsed.highlights.map((h) => ({ ...h, bookId: 'b1' }));
    const exported = exportBookToObsidianMarkdown(
      {
        id: 'b1',
        title: parsed.title,
        tags: parsed.tags,
        origin: 'obsidian',
        primaryFormat: 'md',
        coverVariant: 'ivory',
        sourceBlobIds: [],
        chapterCount: 1,
        highlightCount: hls.length,
        lastOpenedAt: 1000,
        progressPct: 0,
        createdAt: 1000,
        updatedAt: 1000,
      },
      [ch],
      hls,
      []
    );
    expect(exported).toContain('==不确定性的度量==');
  });

  it('converts Mubu HTML color/highlight spans into Highlights and parses OPML hierarchy', () => {
    const html = `<html><head><title>微观经济学</title></head><body>
      <h1>第一章 供给与需求</h1>
      <p>价格机制的核心作用在于<span style="color:#d93025">自发调节资源配置</span>，并形成<mark>均衡价格</mark>。</p>
    </body></html>`;
    const bundle = parseMubuHtml(html, 'econ.html', 'mubu');
    expect(bundle.origin).toBe('mubu');
    expect(bundle.highlights.map((h) => h.text)).toEqual(
      expect.arrayContaining(['自发调节资源配置', '均衡价格'])
    );

    const opml = `<?xml version="1.0" encoding="UTF-8"?><opml version="2.0"><head><title>法理学</title></head><body><outline text="法律渊源"><outline text="成文法" _note="宪法、法律、法规" /></outline></body></opml>`;
    const opmlBundle = parseMubuOpml(opml, 'law.opml');
    expect(opmlBundle.title).toBe('法理学');
    expect(opmlBundle.chapters[0].structuredNoteMd).toContain('成文法');
  });

  it('decodes Mubu OPML _mubu_text highlights, _mubu_note, and preserves recursive outline hierarchy', () => {
    const rich1 = encodeURIComponent('<span>社会工作是科学的</span><span class="highlight-yellow">社会服务</span>');
    const rich2 = encodeURIComponent('<span>以</span><span class="text-color-red">助人为目的</span><span>的活动</span>');
    const rich3 = encodeURIComponent('<span>核心概念</span><span class="text-color-purple">双重阐释</span>');
    const noteEnc = encodeURIComponent('<span>重要考点说明</span>');
    const opml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>个案工作</title></head>
  <body>
    <outline text="第一章 概论">
      <outline text="基本定义" _mubu_text="${rich1}" _mubu_note="${noteEnc}">
        <outline text="本质特征" _mubu_text="${rich2}">
          <outline text="深入理解" _mubu_text="${rich3}" />
        </outline>
      </outline>
    </outline>
  </body>
</opml>`;
    const bundle = parseMubuOpml(opml, 'casework.opml');
    expect(bundle.title).toBe('个案工作');
    expect(bundle.highlights.map((h) => h.text)).toEqual([
      '社会服务',
      '助人为目的',
      '双重阐释',
    ]);
    const outlineBlk = bundle.chapters[0].blocks.find((b) => b.type === 'outline');
    expect(outlineBlk).toBeDefined();
    if (outlineBlk && outlineBlk.type === 'outline') {
      expect(outlineBlk.items[0].note).toBe('重要考点说明');
      expect(outlineBlk.items[0].children[0].children[0].text).toContain('双重阐释');
      // Verify exact highlight offsets match node text
      const topHl = bundle.highlights[0];
      expect(outlineBlk.items[0].text.slice(topHl.startOffset, topHl.endOffset)).toBe('社会服务');
      expect(topHl.blockId).toBe(outlineBlk.items[0].id);
    }
    // Indentation preserved in structuredNoteMd (not stripped by trim)
    expect(bundle.chapters[0].structuredNoteMd).toContain('\n  - 以助人为目的的活动');
    expect(bundle.chapters[0].structuredNoteMd).toContain('\n    - 核心概念双重阐释');
  });

  it('parses offline PPTX and EPUB zip fixtures', async () => {
    const pptZip = new JSZip();
    pptZip.file(
      'ppt/slides/slide1.xml',
      `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>操作系统进程调度</a:t></a:r></a:p><a:p><a:r><a:t>时间片轮转适合交互式系统</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`
    );
    const pptBuf = await pptZip.generateAsync({ type: 'arraybuffer' });
    const pptParsed = await parsePptxBuffer(pptBuf, 'os.pptx');
    expect(pptParsed.chapters[0].title).toContain('操作系统进程调度');

    const epubZip = new JSZip();
    epubZip.file(
      'META-INF/container.xml',
      `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`
    );
    epubZip.file(
      'OEBPS/content.opf',
      `<package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>心理学导论</dc:title></metadata><manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="ch1"/></spine></package>`
    );
    epubZip.file('OEBPS/ch1.xhtml', `<html><body><h1>记忆的三级加工</h1><p>工作记忆容量有限，通常为7加减2个组块。</p></body></html>`);
    const epubBuf = await epubZip.generateAsync({ type: 'arraybuffer' });
    const epubParsed = await parseEpubBuffer(epubBuf, 'psy.epub');
    expect(epubParsed.title).toBe('心理学导论');
    expect(epubParsed.chapters.length).toBe(1);
  });

  it('extracts Chinese exam-pattern highlights and flashcards without any API key', () => {
    const res = runOfflineRuleHighlight(
      'b1',
      {
        id: 'c1',
        bookId: 'b1',
        title: '传播效果',
        order: 0,
        sourceFileName: 'a.txt',
        sourceFormat: 'txt',
        blocks: [{
          id: 'blk1',
          type: 'paragraph',
          text: '议程设置理论的核心是“大众传媒决定公众想什么”。该理论包括认知层面的显著性转移，详见《传播学教程》。',
        }],
        structuredNoteMd: '',
        createdAt: 1000,
      },
      'high'
    );
    expect(res.highlights.length).toBeGreaterThanOrEqual(2);
    expect(res.flashcards.length).toBe(res.highlights.length);
    expect(res.structuredNoteMd).toContain('议程设置理论');
  });

  it('detects Mubu origin and parses indented structuredNoteMd back into collapsible outline tree', () => {
    expect(detectMubuOrigin('<outline _mubu_text="%3Cspan%3Ehi%3C/span%3E" />', 'doc.opml')).toBe(true);
    expect(detectMubuOrigin('<span class="highlight-yellow">重点</span>', 'note.html')).toBe(true);
    expect(detectMubuOrigin('普通文本内容', 'plain.txt')).toBe(false);

    const md = `## 社会工作是什么
- 社会工作的含义与性质
  - 社会工作的一般定义
    - 本质是一种助人活动
      注：区别于慈善和志愿活动
    - 鲜明特征是服务贫弱群体
  - 社会工作的性质`;
    const segs = parseStructuredNoteToSegments(md, 'ch1');
    expect(segs.length).toBe(2);
    expect(segs[0].kind).toBe('heading');
    expect(segs[1].kind).toBe('outline');
    if (segs[1].kind === 'outline') {
      expect(segs[1].items.length).toBe(1);
      expect(maxOutlineDepth(segs[1].items)).toBe(2);
      const leaf = segs[1].items[0].children[0].children[0];
      expect(leaf.text).toBe('本质是一种助人活动');
      expect(leaf.note).toBe('区别于慈善和志愿活动');
      expect(leaf.id).toBe('note-ch1-3');
    }
  });

  it('extracts rule highlights from outline blocks without overwriting existing import highlights', () => {
    const ch = {
      id: 'ch-ol',
      bookId: 'b1',
      title: '社会工作',
      order: 0,
      sourceFileName: 'sw.opml',
      sourceFormat: 'opml' as const,
      blocks: [
        {
          id: 'blk-ol',
          type: 'outline' as const,
          items: [
            {
              id: 'on-1',
              text: '社会工作的核心是专业助人活动，详见《社会工作导论》。',
              children: [
                {
                  id: 'on-2',
                  text: '社会工作本质是一种科学的助人活动。',
                  children: [],
                },
              ],
            },
          ],
        },
      ],
      structuredNoteMd: '',
      createdAt: 1000,
    };

    const existingImport = [
      {
        id: 'hl-imp-1',
        bookId: 'b1',
        chapterId: 'ch-ol',
        blockId: 'on-1',
        text: '专业助人活动',
        startOffset: 8,
        endOffset: 14,
        source: 'import' as const,
        createdAt: 999,
      },
    ];

    const res = runOfflineRuleHighlight('b1', ch, 'high', existingImport);
    // Keeps original import highlight intact
    expect(res.highlights.some((h) => h.id === 'hl-imp-1' && h.source === 'import')).toBe(true);
    // Adds non-overlapping rule highlights on outline nodes
    expect(res.highlights.some((h) => h.source === 'rule' && h.blockId === 'on-2')).toBe(true);
    // Clean Microeconomics-style module heading + bullet hierarchy in structuredNoteMd
    expect(res.structuredNoteMd).toContain('### 社会工作的核心是专业助人活动，详见《社会工作导论》。\n- 社会工作本质是一种科学的助人活动。');
  });

  it('supports Mubu-style outline editing (sibling/child/indent/outdent/note/delete) and Markdown round-trip', () => {
    const initial = [
      { id: 'n1', text: '第一章 概念', children: [] },
    ];
    // Enter sibling
    const sib = insertOutlineSiblingAfter(initial, 'n1', '核心定义');
    expect(sib.next.length).toBe(2);
    // Tab indent second node under first
    const indented = indentOutlineNode(sib.next, sib.newId);
    expect(indented.length).toBe(1);
    expect(indented[0].children[0].text).toBe('核心定义');
    // Add child + note
    const withChild = insertOutlineChild(indented, sib.newId, '助人自助');
    const withNote = updateOutlineNodeNote(withChild.next, withChild.newId, '必背考点');
    expect(withNote[0].children[0].children[0].note).toBe('必背考点');
    // Shift+Tab outdent child up one level
    const outdented = outdentOutlineNode(withNote, withChild.newId);
    expect(outdented[0].children.length).toBe(2);
    // Round-trip Markdown serialization -> parse back
    const md = serializeOutlineToMarkdown(outdented, '社会工作');
    expect(md).toContain('## 社会工作');
    expect(md).toContain('  - 助人自助');
    expect(md).toContain('    注：必背考点');
    const parsedBack = extractEditableOutlineFromMarkdown(md, 'ch-rt');
    expect(parsedBack.length).toBe(1);
    expect(parsedBack[0].children[1].note).toBe('必背考点');
    // Delete node and return previous focus id
    const deleted = deleteOutlineNode(outdented, withChild.newId);
    expect(deleted.next[0].children.length).toBe(1);
    expect(deleted.focusId).toBe(sib.newId);
  });

  it('splits Mubu OPML into level-2 subchapters when splitDepth is 2', () => {
    const opml = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>社会工作导论</title></head>
  <body>
    <outline text="第一篇 基础">
      <outline text="第一章 什么是社会工作">
        <outline text="核心定义" />
      </outline>
      <outline text="第二章 历史发展">
        <outline text="专业起源" />
      </outline>
    </outline>
  </body>
</opml>`;
    const ch1 = parseMubuOpml(opml, 'sw.opml', { splitDepth: 1 });
    expect(ch1.chapters.length).toBe(1);

    const ch2 = parseMubuOpml(opml, 'sw.opml', { splitDepth: 2 });
    expect(ch2.chapters.length).toBe(2);
    expect(ch2.chapters[0].title).toContain('第一篇 基础');
    expect(ch2.chapters[0].title).toContain('第一章 什么是社会工作');
    expect(ch2.chapters[1].title).toContain('第二章 历史发展');
  });

  it('differentiates low / medium / high rule highlight densities on outline trees', () => {
    const items = Array.from({ length: 18 }, (_, i) => ({
      id: `n-${i}`,
      text: `知识点${i + 1}：社会工作核心方法包括个案、小组与社区工作，其本质是专业助人。`,
      children: [
        {
          id: `n-${i}-c1`,
          text: `细分特征${i + 1}：强调价值伦理与服务对象的自主权。`,
          children: [
            {
              id: `n-${i}-c2`,
              text: `深层拓展${i + 1}：注重制度建设与长期社会支持网络。`,
              children: [],
            },
          ],
        },
      ],
    }));

    const ch = {
      id: 'ch-dense',
      bookId: 'b1',
      title: '测试章节',
      order: 0,
      sourceFileName: 'test.opml',
      sourceFormat: 'opml' as const,
      blocks: [{ id: 'blk-ol', type: 'outline' as const, items }],
      structuredNoteMd: '',
      createdAt: 1000,
    };

    const low = runOfflineRuleHighlight('b1', ch, 'low').highlights.filter((h) => h.source === 'rule').length;
    const med = runOfflineRuleHighlight('b1', ch, 'medium').highlights.filter((h) => h.source === 'rule').length;
    const high = runOfflineRuleHighlight('b1', ch, 'high').highlights.filter((h) => h.source === 'rule').length;
    expect(low).toBeGreaterThan(0);
    expect(med).toBeGreaterThan(low);
    expect(high).toBeGreaterThan(med);
  });

  it('wraps and toggles inline formatting markers with wrapSelectionWithFormat', () => {
    const bold = wrapSelectionWithFormat('重点内容测试', 0, 4, getFormatWrapper({ type: 'bold' }));
    expect(bold.nextText).toBe('**重点内容**测试');

    const unbold = wrapSelectionWithFormat(bold.nextText, 2, 6, getFormatWrapper({ type: 'bold' }));
    expect(unbold.nextText).toBe('重点内容测试');

    const ul = wrapSelectionWithFormat('下划线文本', 0, 3, getFormatWrapper({ type: 'underline' }));
    expect(ul.nextText).toBe('<u>下划线</u>文本');

    const color = wrapSelectionWithFormat('朱砂重点', 0, 4, getFormatWrapper({ type: 'color', color: 'crimson' }));
    expect(color.nextText).toBe('<span class="fmt-color-crimson">朱砂重点</span>');

    const hl = wrapSelectionWithFormat('荧光标记', 0, 4, getFormatWrapper({ type: 'highlight' }));
    expect(hl.nextText).toBe('==荧光标记==');
  });

  it('splits both plain and bullet-prefixed AI markdown tables into table chunks', () => {
    const md = [
      '- 专业与制度',
      '- | 服务类型 | 要点 |',
      '- | --- | --- |',
      '- | 商业服务 | 营利性服务 |',
      '- | 非营利服务 | 不以营利为目的 |',
      '- 二、社会工作的性质',
    ].join('\n');
    const chunks = splitMarkdownNoteWithTables(md);
    expect(chunks.length).toBe(3);
    expect(chunks[0].kind).toBe('outline');
    expect(chunks[1].kind).toBe('table');
    if (chunks[1].kind === 'table') {
      expect(chunks[1].headers).toEqual(['服务类型', '要点']);
      expect(chunks[1].rows).toEqual([
        ['商业服务', '营利性服务'],
        ['非营利服务', '不以营利为目的'],
      ]);
    }
    expect(chunks[2].kind).toBe('outline');
  });
});
