import { describe, expect, it } from 'vitest';
import type { Chapter, Flashcard, Highlight } from '../domain/types';
import {
  buildFlashcardsForUncoveredHighlights,
  buildMultiClozeCard,
  extractInlineHighlightSpans,
  extractSentenceAroundSelection,
} from '../memory/clozeBuilder';
import { stripInlineFormatting } from '../../components/reader/RichTextInline';

describe('extractSentenceAroundSelection', () => {
  it('extracts surrounding Chinese sentence at start, middle, and end of paragraph', () => {
    const para = '第一句介绍背景。  第二句核心是主动回忆！第三句总结收尾；第四句无句号';

    // Start sentence
    const s1Target = '背景';
    const s1Idx = para.indexOf(s1Target);
    const r1 = extractSentenceAroundSelection(para, s1Idx, s1Idx + s1Target.length);
    expect(r1.sentence).toBe('第一句介绍背景。');
    expect(r1.front).toBe('第一句介绍【 ____ 】。');
    expect(r1.back).toBe('背景');
    expect(r1.sourceExcerpt).toBe('第一句介绍背景。');

    // Middle sentence with leading spaces trimmed
    const s2Target = '主动回忆';
    const s2Idx = para.indexOf(s2Target);
    const r2 = extractSentenceAroundSelection(para, s2Idx, s2Idx + s2Target.length);
    expect(r2.sentence).toBe('第二句核心是主动回忆！');
    expect(r2.front).toBe('第二句核心是【 ____ 】！');
    expect(r2.back).toBe('主动回忆');

    // End sentence without trailing punctuation
    const s4Target = '无句号';
    const s4Idx = para.indexOf(s4Target);
    const r4 = extractSentenceAroundSelection(para, s4Idx, s4Idx + s4Target.length);
    expect(r4.sentence).toBe('第四句无句号');
    expect(r4.front).toBe('第四句【 ____ 】');
    expect(r4.back).toBe('无句号');
  });

  it('handles English punctuation followed by whitespace/end without splitting decimals', () => {
    const text = 'Intro line here. Elasticity is 1.5 in practice! Next sentence?';
    const target = '1.5';
    const start = text.indexOf(target);
    const res = extractSentenceAroundSelection(text, start, start + target.length);
    expect(res.sentence).toBe('Elasticity is 1.5 in practice!');
    expect(res.front).toBe('Elasticity is 【 ____ 】 in practice!');
    expect(res.back).toBe('1.5');
    expect(res.sourceExcerpt).toBe('Elasticity is 1.5 in practice!');
  });

  it('handles newline boundaries and trims selection whitespace', () => {
    const text = '第一行\n  第二行强调 提取练习  \n第三行';
    const start = text.indexOf(' 提取练习 ');
    const res = extractSentenceAroundSelection(text, start, start + ' 提取练习 '.length);
    expect(res.sentence).toBe('第二行强调 提取练习');
    expect(res.back).toBe('提取练习');
    expect(res.front).toBe('第二行强调 【 ____ 】');
  });
});

describe('extractInlineHighlightSpans', () => {
  it('extracts ==...== and colored highlight spans with exact clean-text offsets', () => {
    const md =
      '**重点**：==主动回忆==能强化[[提取路径|提取线索]]，而<span class="fmt-hl-teal">间隔重复</span>能延缓<span class="fmt-hl-crimson">遗忘曲线</span>下滑。';
    const clean = stripInlineFormatting(md);
    const spans = extractInlineHighlightSpans(md);

    expect(spans).toHaveLength(3);
    expect(spans.map((s) => s.text)).toEqual(['主动回忆', '间隔重复', '遗忘曲线']);
    for (const sp of spans) {
      expect(clean.slice(sp.start, sp.end)).toBe(sp.text);
    }
  });
});

describe('buildMultiClozeCard', () => {
  it('merges 4 blanks in one paragraph into 4 blanks on front and ①②③④ list on back', () => {
    const clean =
      '传播过程的五大要素包括谁、说什么、通过什么渠道、对谁以及取得什么效果。';
    const spans = [
      { text: '谁' },
      { text: '说什么' },
      { text: '通过什么渠道' },
      { text: '取得什么效果' },
    ];
    const res = buildMultiClozeCard(clean, spans);

    expect(res.blankCount).toBe(4);
    expect(res.front).toBe(
      '传播过程的五大要素包括【 ____ 】、【 ____ 】、【 ____ 】、对谁以及【 ____ 】。'
    );
    expect(res.back).toBe('① 谁\n② 说什么\n③ 通过什么渠道\n④ 取得什么效果');
    expect(res.sourceExcerpt).toBe(clean);
  });

  it('uses unnumbered answer for 1 blank and drops overlapping duplicates', () => {
    const clean = '需求价格弹性衡量需求量对价格变动的敏感程度。';
    const idx = clean.indexOf('敏感程度');
    const res = buildMultiClozeCard(clean, [
      { text: '敏感程度', start: idx, end: idx + 4 },
      { text: '敏感', start: idx, end: idx + 2 },
    ]);

    expect(res.blankCount).toBe(1);
    expect(res.front).toBe('需求价格弹性衡量需求量对价格变动的【 ____ 】。');
    expect(res.back).toBe('敏感程度');
  });

  it('falls back to numeric numbering beyond 20 blanks', () => {
    const items = Array.from({ length: 21 }, (_, i) => `词${i + 1}`);
    const clean = items.join('、');
    const res = buildMultiClozeCard(
      clean,
      items.map((text) => ({ text }))
    );

    expect(res.blankCount).toBe(21);
    expect(res.back).toContain('⑳ 词20');
    expect(res.back).toContain('21. 词21');
  });
});

describe('buildFlashcardsForUncoveredHighlights', () => {
  const chapter: Chapter = {
    id: 'ch-econ-1',
    bookId: 'book-econ',
    title: '弹性理论与消费者均衡',
    order: 0,
    sourceFileName: '微观经济学.opml',
    sourceFormat: 'opml',
    blocks: [
      {
        id: 'se-b2',
        type: 'paragraph',
        text: '需求价格弹性衡量商品需求量对价格变动的敏感程度，其定义式为需求量变动百分比与价格变动百分比之比。',
      },
      {
        id: 'se-b4',
        type: 'paragraph',
        text: '当商品富有弹性（Ed > 1）时，适当降价可以增加总收益；当商品缺乏弹性（Ed < 1）时，降价反而会导致总收益减少。',
      },
      {
        id: 'se-ol',
        type: 'outline',
        items: [
          {
            id: 'node-1',
            text: '==边际效用递减规律==解释了需求曲线向右下方倾斜的原因。',
            children: [],
          },
        ],
      },
    ],
    structuredNoteMd: '',
    createdAt: 1000,
  };

  it('backfills flashcards for uncovered import/manual highlights without duplicating covered ones', () => {
    const p1Text =
      '需求价格弹性衡量商品需求量对价格变动的敏感程度，其定义式为需求量变动百分比与价格变动百分比之比。';
    const p2Text =
      '当商品富有弹性（Ed > 1）时，适当降价可以增加总收益；当商品缺乏弹性（Ed < 1）时，降价反而会导致总收益减少。';

    const highlights: Highlight[] = [
      {
        id: 'hl-uncovered-import',
        bookId: 'book-econ',
        chapterId: 'ch-econ-1',
        blockId: 'se-b2',
        text: '需求量对价格变动的敏感程度',
        startOffset: p1Text.indexOf('需求量对价格变动的敏感程度'),
        endOffset: p1Text.indexOf('需求量对价格变动的敏感程度') + '需求量对价格变动的敏感程度'.length,
        source: 'import',
        createdAt: 1000,
      },
      {
        id: 'hl-covered-by-id',
        bookId: 'book-econ',
        chapterId: 'ch-econ-1',
        blockId: 'se-b4',
        text: '富有弹性（Ed > 1）',
        startOffset: p2Text.indexOf('富有弹性（Ed > 1）'),
        endOffset: p2Text.indexOf('富有弹性（Ed > 1）') + '富有弹性（Ed > 1）'.length,
        source: 'import',
        createdAt: 1000,
      },
      {
        id: 'hl-covered-by-back',
        bookId: 'book-econ',
        chapterId: 'ch-econ-1',
        blockId: 'se-b4',
        text: '降价反而会导致总收益减少',
        startOffset: p2Text.indexOf('降价反而会导致总收益减少'),
        endOffset: p2Text.indexOf('降价反而会导致总收益减少') + '降价反而会导致总收益减少'.length,
        source: 'manual',
        createdAt: 1000,
      },
      {
        id: 'hl-outline-node',
        bookId: 'book-econ',
        chapterId: 'ch-econ-1',
        blockId: 'node-1',
        text: '边际效用递减规律',
        startOffset: 0,
        endOffset: 8,
        source: 'import',
        createdAt: 1000,
      },
    ];

    const existingCards: Flashcard[] = [
      {
        id: 'fc-existing-1',
        bookId: 'book-econ',
        chapterId: 'ch-econ-1',
        highlightId: 'hl-covered-by-id',
        kind: 'qa',
        front: '富有弹性时降价的影响？',
        back: '适当降价可以增加总收益',
        stability: 2,
        difficulty: 4,
        elapsedDays: 1,
        scheduledDays: 2,
        reps: 1,
        lapses: 0,
        state: 'review',
        dueAt: 9999999999999,
        createdAt: 1000,
      },
      {
        id: 'fc-existing-2',
        bookId: 'book-econ',
        chapterId: 'ch-econ-1',
        kind: 'cloze',
        front: '缺乏弹性时【 ____ 】。',
        back: '降价反而会导致总收益减少',
        stability: 1.5,
        difficulty: 5,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 0,
        lapses: 0,
        state: 'new',
        dueAt: 1000,
        createdAt: 1000,
      },
    ];

    const created = buildFlashcardsForUncoveredHighlights(
      'book-econ',
      chapter,
      highlights,
      existingCards
    );

    expect(created).toHaveLength(2);
    expect(created.map((c) => c.highlightId)).toEqual([
      'hl-uncovered-import',
      'hl-outline-node',
    ]);

    const c0 = created[0];
    expect(c0.kind).toBe('cloze');
    expect(c0.state).toBe('new');
    expect(c0.front).toBe(
      '需求价格弹性衡量商品【 ____ 】，其定义式为需求量变动百分比与价格变动百分比之比。'
    );
    expect(c0.back).toBe('需求量对价格变动的敏感程度');
    expect(c0.sourceExcerpt).toBe(p1Text);

    const c1 = created[1];
    expect(c1.front).toBe('【 ____ 】解释了需求曲线向右下方倾斜的原因。');
    expect(c1.back).toBe('边际效用递减规律');
  });
});
