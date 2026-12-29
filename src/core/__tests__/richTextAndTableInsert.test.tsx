import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  htmlToInlineMarkdown,
  inlineTokensToHtml,
  renderRichInlineTokens,
  stripInlineFormatting,
} from '../../components/reader/RichTextInline';
import {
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
});
