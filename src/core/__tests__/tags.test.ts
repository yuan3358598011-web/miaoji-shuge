import { describe, expect, it } from 'vitest';
import {
  extractInlineHashtagsFromChapter,
  mergeBookTags,
  parseTagInput,
} from '../connectors/tags';
import type { RichBlock } from '../domain/types';

describe('Tag normalization, extraction & merging', () => {
  describe('parseTagInput', () => {
    it('splits on commas, Chinese enumeration comma, and whitespace while stripping # and deduplicating', () => {
      const parsed = parseTagInput('  #考研，专业课、社会工作 , 考研\t#笔记\n##政治 #标签 标签  ');
      expect(parsed).toEqual(['考研', '专业课', '社会工作', '笔记', '政治']);
    });

    it('returns empty array for blank input or only placeholder/hash tokens', () => {
      expect(parseTagInput('')).toEqual([]);
      expect(parseTagInput('   #  ##  #标签  标签  ')).toEqual([]);
    });
  });

  describe('extractInlineHashtagsFromChapter', () => {
    it('extracts tags from paragraphs, headings, recursive outline nodes, and structuredNoteMd', () => {
      const blocks: RichBlock[] = [
        { id: 'h1', type: 'heading', level: 2, text: '社会工作理论 #社会工作' },
        { id: 'p1', type: 'paragraph', text: '这是核心考点 #考研重点 以及 #AI_2026。' },
        {
          id: 'ol1',
          type: 'outline',
          items: [
            {
              id: 'n1',
              text: '父节点 #社会工作 #专业课',
              note: '附注 #背诵卡片',
              children: [
                {
                  id: 'n1-1',
                  text: '子节点 #高频考点-1',
                  note: '深层附注 #冲刺',
                  children: [],
                },
              ],
            },
          ],
        },
      ];

      const structuredNoteMd = [
        '# 一级标题',
        '## 二级标题',
        '- 整理笔记 #社会工作 #结构化笔记',
      ].join('\n');

      const tags = extractInlineHashtagsFromChapter({ blocks, structuredNoteMd });
      expect(tags).toEqual([
        '社会工作',
        '考研重点',
        'AI_2026',
        '专业课',
        '背诵卡片',
        '高频考点-1',
        '冲刺',
        '结构化笔记',
      ]);
    });

    it('ignores Markdown headings, literal #标签 placeholder, hex colors, and URL fragments', () => {
      const blocks: RichBlock[] = [
        { id: 'p1', type: 'paragraph', text: '# 标题 ## 二级标题 ### 三级标题 ##无空格标题' },
        { id: 'p2', type: 'paragraph', text: '占位符 #标签 与色值 #fff #FFF #1e5e55 #ff00aa #11223344' },
        { id: 'p3', type: 'paragraph', text: '链接 [参考](https://example.com/page#section) 和 #有效标签' },
      ];

      const structuredNoteMd = [
        '# 章节标题',
        '## 子章节',
        '- #标签 色值 #ff00aa 有效 #考纲',
      ].join('\n');

      const tags = extractInlineHashtagsFromChapter({ blocks, structuredNoteMd });
      expect(tags).toEqual(['有效标签', '考纲']);
    });
  });

  describe('mergeBookTags', () => {
    it('preserves existing tag order and appends unique incoming tags', () => {
      const merged = mergeBookTags(
        ['专业课', '考研'],
        ['#考研', '社会工作', '#标签', '专业课', '冲刺']
      );
      expect(merged).toEqual(['专业课', '考研', '社会工作', '冲刺']);
    });
  });
});
