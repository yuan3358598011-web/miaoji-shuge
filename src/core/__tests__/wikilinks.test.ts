import { describe, expect, it } from 'vitest';
import {
  buildKnowledgeLinkIndex,
  getAutoLinkTerms,
  resolveWikiLink,
  searchKnowledgeBase,
  splitTextWithAutoLinks,
} from '../connectors/wikilinks';
import type { Book, Chapter } from '../domain/types';

describe('Knowledge WikiLinks & Global Search', () => {
  const books: Book[] = [
    {
      id: 'b1',
      title: '社会工作导论',
      tags: [],
      origin: 'mubu',
      primaryFormat: 'opml',
      coverVariant: 'ivory',
      sourceBlobIds: [],
      chapterCount: 2,
      highlightCount: 0,
      lastOpenedAt: 1000,
      progressPct: 0,
      createdAt: 1000,
      updatedAt: 1000,
    },
  ];

  const chapters: Chapter[] = [
    {
      id: 'c1',
      bookId: 'b1',
      title: '第一章 社会工作是什么',
      order: 0,
      sourceFileName: 'sw.opml',
      sourceFormat: 'opml',
      blocks: [
        {
          id: 'blk1',
          type: 'outline',
          items: [
            { id: 'n1', text: '在实践中经常需要运用整合社会工作视角解决问题。', children: [] },
          ],
        },
      ],
      structuredNoteMd: '',
      createdAt: 1000,
    },
    {
      id: 'c2',
      bookId: 'b1',
      title: '整合社会工作',
      order: 1,
      sourceFileName: 'sw.opml',
      sourceFormat: 'opml',
      blocks: [
        {
          id: 'blk2',
          type: 'outline',
          items: [
            {
              id: 'n2',
              text: '整合社会工作的三大维度',
              children: [{ id: 'n2-1', text: '价值、知识与技巧整合', children: [] }],
            },
          ],
        },
      ],
      structuredNoteMd: '',
      createdAt: 1000,
    },
  ];

  it('indexes chapter titles and branch headings and resolves wiki links across chapters', () => {
    const index = buildKnowledgeLinkIndex(books, chapters);
    const hit = resolveWikiLink('整合社会工作', index);
    expect(hit).not.toBeNull();
    expect(hit?.chapterId).toBe('c2');

    const autoTerms = getAutoLinkTerms(index, 'c1');
    expect(autoTerms).toContain('整合社会工作');

    const parts = splitTextWithAutoLinks('经常需要运用整合社会工作视角解决问题', autoTerms);
    expect(parts.some((p) => p.kind === 'link' && p.value === '整合社会工作')).toBe(true);
  });

  it('searches across books, chapters, and nested outline knowledge points', () => {
    const results = searchKnowledgeBase('技巧整合', books, chapters);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].chapterId).toBe('c2');
    expect(results[0].title).toContain('技巧整合');
  });
});
