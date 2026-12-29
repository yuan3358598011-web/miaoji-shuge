import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  htmlToInlineMarkdown,
  inlineTokensToHtml,
  renderRichInlineTokens,
  stripInlineFormatting,
} from '../../components/reader/RichTextInline';
import { RichEditable, type FormatApplyResult, type RichEditorHandle } from '../../components/reader/RichEditable';
import {
  insertBlockAtCursor,
  insertBulletIntoNoteMarkdown,
  insertTableIntoBlocks,
  insertTableIntoNoteMarkdown,
  splitMarkdownNoteWithTables,
} from '../connectors/outlineTree';
import type { RichBlock } from '../domain/types';

describe('External link round-trip in RichTextInline', () => {
  it('round-trips https and http external links between Markdown and contentEditable HTML', () => {
    const md = '参考 [认知科学手册](https://example.com/guide?ref=1#intro) 与 [旧版文档](http://docs.example.org/v1)';
    const html = inlineTokensToHtml(md);

    expect(html).toContain('<a class="fmt-extlink" href="https://example.com/guide?ref=1#intro" data-href="https://example.com/guide?ref=1#intro" target="_blank" rel="noopener noreferrer">认知科学手册</a>');
    expect(html).toContain('<a class="fmt-extlink" href="http://docs.example.org/v1" data-href="http://docs.example.org/v1" target="_blank" rel="noopener noreferrer">旧版文档</a>');

    const root = document.createElement('div');
    root.innerHTML = html;
    expect(htmlToInlineMarkdown(root)).toBe(md);
  });

  it('round-trips nested inline formatting inside external links and internal wikilinks', () => {
    const md = '点击 [**加粗外链**](https://example.com/bold) 或 [[整合社会工作|社会工作]]';
    const html = inlineTokensToHtml(md);
    const root = document.createElement('div');
    root.innerHTML = html;

    expect(htmlToInlineMarkdown(root)).toBe(md);
    expect(stripInlineFormatting(md)).toBe('点击 加粗外链 或 社会工作');
  });

  it('renders external links as safe anchor elements in read mode', () => {
    const markup = renderToStaticMarkup(
      <>{renderRichInlineTokens('访问 [官网](https://example.com) 获取更多', 't1')}</>
    );
    expect(markup).toContain('<a href="https://example.com" target="_blank" rel="noopener noreferrer" class="fmt-extlink" title="https://example.com">官网</a>');
  });
});

describe('Cursor-positioned table insertion', () => {
  const sampleTableBlock: RichBlock = {
    id: 'tbl-new',
    type: 'table',
    headers: ['列 1', '列 2'],
    rows: [['单元格 1-1', '单元格 1-2']],
  };

  it('inserts table immediately after the active paragraph or outline block instead of appending at end', () => {
    const blocks: RichBlock[] = [
      { id: 'p1', type: 'paragraph', text: '第一段' },
      {
        id: 'ol1',
        type: 'outline',
        items: [
          {
            id: 'n1',
            text: '根节点',
            children: [{ id: 'n1-1', text: '子节点', children: [] }],
          },
        ],
      },
      { id: 'p3', type: 'paragraph', text: '第三段' },
    ];

    const afterP1 = insertTableIntoBlocks(blocks, sampleTableBlock, 'p1');
    expect(afterP1.map((b) => b.id)).toEqual(['p1', 'tbl-new', 'ol1', 'p3']);

    const afterNestedNode = insertTableIntoBlocks(blocks, sampleTableBlock, 'n1-1');
    expect(afterNestedNode.map((b) => b.id)).toEqual(['p1', 'ol1', 'tbl-new', 'p3']);

    const fallbackAppend = insertTableIntoBlocks(blocks, sampleTableBlock, undefined);
    expect(fallbackAppend.map((b) => b.id)).toEqual(['p1', 'ol1', 'p3', 'tbl-new']);
  });

  it('splits paragraph mid-sentence, inserts before at start, and inserts after at end', () => {
    const blocks: RichBlock[] = [
      { id: 'p1', type: 'paragraph', text: '前半句后半句' },
      { id: 'p2', type: 'paragraph', text: '结尾段落' },
    ];

    // Mid-sentence split: "前半句" + table + "后半句"
    const midSplit = insertTableIntoBlocks(blocks, sampleTableBlock, 'p1', {
      beforeMarkdown: '前半句',
      afterMarkdown: '后半句',
      isAtStart: false,
      isAtEnd: false,
    });
    expect(midSplit.map((b) => b.type)).toEqual(['paragraph', 'table', 'paragraph', 'paragraph']);
    expect(midSplit[0]).toMatchObject({ id: 'p1', type: 'paragraph', text: '前半句' });
    expect(midSplit[1]).toMatchObject({ id: 'tbl-new', type: 'table' });
    expect(midSplit[2]).toMatchObject({ type: 'paragraph', text: '后半句' });
    expect(midSplit[3]).toMatchObject({ id: 'p2', type: 'paragraph', text: '结尾段落' });

    // Start-of-paragraph insert: table placed before paragraph
    const atStart = insertTableIntoBlocks(blocks, sampleTableBlock, 'p1', {
      beforeMarkdown: '',
      afterMarkdown: '前半句后半句',
      isAtStart: true,
      isAtEnd: false,
    });
    expect(atStart.map((b) => b.id)).toEqual(['tbl-new', 'p1', 'p2']);

    // End-of-paragraph insert: table placed after paragraph
    const atEnd = insertTableIntoBlocks(blocks, sampleTableBlock, 'p1', {
      beforeMarkdown: '前半句后半句',
      afterMarkdown: '',
      isAtStart: false,
      isAtEnd: true,
    });
    expect(atEnd.map((b) => b.id)).toEqual(['p1', 'tbl-new', 'p2']);
  });

  it('splits paragraph cleanly when inserting an outline block mid-sentence via insertBlockAtCursor', () => {
    const blocks: RichBlock[] = [
      { id: 'p1', type: 'paragraph', text: '前半句后半句' },
      { id: 'p2', type: 'paragraph', text: '结尾段落' },
    ];
    const sampleOutlineBlock: RichBlock = {
      id: 'ol-new',
      type: 'outline',
      items: [{ id: 'on-1', text: '', children: [] }],
    };

    const midSplit = insertBlockAtCursor(blocks, sampleOutlineBlock, 'p1', {
      beforeMarkdown: '前半句',
      afterMarkdown: '后半句',
      isAtStart: false,
      isAtEnd: false,
    });
    expect(midSplit.map((b) => b.type)).toEqual(['paragraph', 'outline', 'paragraph', 'paragraph']);
    expect(midSplit[0]).toMatchObject({ id: 'p1', type: 'paragraph', text: '前半句' });
    expect(midSplit[1]).toMatchObject({ id: 'ol-new', type: 'outline' });
    expect(midSplit[2]).toMatchObject({ type: 'paragraph', text: '后半句' });
    expect(midSplit[3]).toMatchObject({ id: 'p2', type: 'paragraph', text: '结尾段落' });

    const atStart = insertBlockAtCursor(blocks, sampleOutlineBlock, 'p1', {
      beforeMarkdown: '',
      afterMarkdown: '前半句后半句',
      isAtStart: true,
      isAtEnd: false,
    });
    expect(atStart.map((b) => b.id)).toEqual(['ol-new', 'p1', 'p2']);

    const atEnd = insertBlockAtCursor(blocks, sampleOutlineBlock, 'p1', {
      beforeMarkdown: '前半句后半句',
      afterMarkdown: '',
      isAtStart: false,
      isAtEnd: true,
    });
    expect(atEnd.map((b) => b.id)).toEqual(['p1', 'ol-new', 'p2']);

    const noteRes = insertBulletIntoNoteMarkdown('## 第一章\n- 第一点\n- 第二点', 'ch1', 'note-ch1-1');
    expect(noteRes.markdown).toBe('## 第一章\n- 第一点\n- \n- 第二点');
    expect(noteRes.insertedNodeId).toBe('note-ch1-2');
  });

  it('inserts Markdown table right after the active line/segment in note mode', () => {
    const noteMd = [
      '## 第一章',
      '- 第一点',
      '  注：补充说明',
      '- 第二点',
      '- 第三点',
    ].join('\n');
    const mdTable = '| 列 1 | 列 2 |\n| --- | --- |\n| R1C1 | R1C2 |';

    // Cursor on `- 第一点` (line index 1, which has a `注：` line at index 2)
    const afterFirst = insertTableIntoNoteMarkdown(noteMd, mdTable, 'ch1', 'note-ch1-1');
    const chunksFirst = splitMarkdownNoteWithTables(afterFirst);
    expect(chunksFirst.map((c) => c.kind)).toEqual(['outline', 'table', 'outline']);
    if (chunksFirst[0].kind === 'outline' && chunksFirst[2].kind === 'outline') {
      expect(chunksFirst[0].markdown).toContain('注：补充说明');
      expect(chunksFirst[2].markdown).toContain('- 第二点');
      expect(chunksFirst[2].markdown).toContain('- 第三点');
    }

    // Subsequent insertion inside the second outline chunk (`note-ch1-c2-0` = `- 第二点`)
    const afterSecond = insertTableIntoNoteMarkdown(afterFirst, mdTable, 'ch1', 'note-ch1-c2-0');
    const chunksSecond = splitMarkdownNoteWithTables(afterSecond);
    expect(chunksSecond.map((c) => c.kind)).toEqual(['outline', 'table', 'outline', 'table', 'outline']);
    if (chunksSecond[2].kind === 'outline' && chunksSecond[4].kind === 'outline') {
      expect(chunksSecond[2].markdown.trim()).toBe('- 第二点');
      expect(chunksSecond[4].markdown.trim()).toBe('- 第三点');
    }
  });

  it('splits a note line mid-sentence around an inserted Markdown table', () => {
    const noteMd = ['## 第一章', '- 前半句后半句', '- 第二点'].join('\n');
    const mdTable = '| 列 1 | 列 2 |\n| --- | --- |\n| R1C1 | R1C2 |';

    const result = insertTableIntoNoteMarkdown(noteMd, mdTable, 'ch1', 'note-ch1-1', '前半句后半句', {
      beforeMarkdown: '前半句',
      afterMarkdown: '后半句',
      isAtStart: false,
      isAtEnd: false,
    });
    const chunks = splitMarkdownNoteWithTables(result);
    expect(chunks.map((c) => c.kind)).toEqual(['outline', 'table', 'outline']);
    if (chunks[0].kind === 'outline' && chunks[2].kind === 'outline') {
      expect(chunks[0].markdown).toContain('- 前半句');
      expect(chunks[0].markdown).not.toContain('后半句');
      expect(chunks[2].markdown).toContain('- 后半句');
      expect(chunks[2].markdown).toContain('- 第二点');
    }
  });
});

describe('Smart # tag toggle and splitAtCaret in RichEditable', () => {
  function mountEditor(initialValue: string) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    let latestHandle: RichEditorHandle | null = null;
    const committed: string[] = [];

    const root = createRoot(container);
    act(() => {
      root.render(
        <RichEditable
          id="ed-test"
          value={initialValue}
          editable
          autoFocus
          focusAtEnd={false}
          onCommit={(md) => committed.push(md)}
          onRegisterEditor={(h) => {
            if (h) latestHandle = h;
          }}
        />
      );
    });

    const selectOffsets = (start: number, end: number) => {
      const el = latestHandle!.element;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let pos = 0;
      let startNode: Node | null = null;
      let startOff = 0;
      let endNode: Node | null = null;
      let endOff = 0;
      let cur: Node | null;
      while ((cur = walker.nextNode())) {
        const len = cur.textContent?.length ?? 0;
        if (!startNode && pos + len >= start) {
          startNode = cur;
          startOff = start - pos;
        }
        if (!endNode && pos + len >= end) {
          endNode = cur;
          endOff = end - pos;
          break;
        }
        pos += len;
      }
      const range = document.createRange();
      range.setStart(startNode!, startOff);
      range.setEnd(endNode!, endOff);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(range);
      latestHandle!.saveSelection();
    };

    const cleanup = () => {
      act(() => root.unmount());
      container.remove();
    };

    const applyTag = (tag?: string): FormatApplyResult | null => {
      let result: FormatApplyResult | null = null;
      act(() => {
        result = latestHandle!.applyFormat(tag !== undefined ? { type: 'insertTag', tag } : { type: 'insertTag' });
      });
      return result;
    };

    return { getHandle: () => latestHandle!, selectOffsets, applyTag, committed, cleanup };
  }

  it('wraps selected text with # without deleting it, and toggles # off on second click', () => {
    const { getHandle, selectOffsets, applyTag, cleanup } = mountEditor('学习重点内容');
    try {
      selectOffsets(2, 4); // "重点"

      const first = applyTag();
      expect(first?.noSelection).toBeUndefined();
      expect(first?.nextMarkdown).toBe('学习#重点内容');
      expect(getHandle().element.querySelector('.fmt-tag')?.textContent).toBe('#重点');

      // Second invocation toggles # off cleanly and preserves the exact word
      const second = applyTag();
      expect(second?.nextMarkdown).toBe('学习重点内容');
      expect(getHandle().element.querySelector('.fmt-tag')).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('returns noSelection when collapsed without tag, and inserts explicit tag without deleting text', () => {
    const { selectOffsets, applyTag, cleanup } = mountEditor('社会工作实务');
    try {
      selectOffsets(2, 2); // collapsed after "社会"

      const emptyRes = applyTag();
      expect(emptyRes?.noSelection).toBe(true);
      expect(emptyRes?.nextMarkdown).toBe('社会工作实务');

      const insertedRes = applyTag('##考点 ');
      expect(insertedRes?.noSelection).toBeUndefined();
      expect(insertedRes?.nextMarkdown).toBe('社会#考点 工作实务');
    } finally {
      cleanup();
    }
  });

  it('splits markdown cleanly at caret across start, middle, and end', () => {
    const { getHandle, selectOffsets, cleanup } = mountEditor('前半句后半句');
    try {
      selectOffsets(0, 0);
      expect(getHandle().splitAtCaret()).toEqual({
        beforeMarkdown: '',
        afterMarkdown: '前半句后半句',
        isAtStart: true,
        isAtEnd: false,
      });

      selectOffsets(3, 3);
      expect(getHandle().splitAtCaret()).toEqual({
        beforeMarkdown: '前半句',
        afterMarkdown: '后半句',
        isAtStart: false,
        isAtEnd: false,
      });

      selectOffsets(6, 6);
      expect(getHandle().splitAtCaret()).toEqual({
        beforeMarkdown: '前半句后半句',
        afterMarkdown: '',
        isAtStart: false,
        isAtEnd: true,
      });
    } finally {
      cleanup();
    }
  });
});
