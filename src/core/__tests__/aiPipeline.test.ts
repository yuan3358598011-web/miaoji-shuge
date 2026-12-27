import { describe, expect, it, vi } from 'vitest';
import {
  autoHighlightNoteFromAnchored,
  buildFrozenSystemPrefix,
  buildSentenceIndexedChapter,
  estimateBatchCost,
  resolveSentenceHighlights,
  runAiBatchForChapters,
  stripSentenceIdsFromNote,
} from '../ai/aiPipeline';
import { BUILTIN_SKILLS, normalizeGitHubSkillUrl, parseSkillMarkdown } from '../skills/skillEngine';
import { MemoryBookDatabase } from '../storage/db';
import type { AiProviderConfig, Chapter } from '../domain/types';

const mockProvider: AiProviderConfig = {
  id: 'deepseek',
  name: 'DeepSeek',
  protocol: 'openai',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: 'sk-test',
  model: 'deepseek-chat',
  inputPricePerMillionCny: 2,
  cachedInputPricePerMillionCny: 0.5,
  outputPricePerMillionCny: 8,
  maxTokensPerTask: 10000,
  dailyTokenBudget: 20000,
  isActive: true,
};

const sampleChapters: Chapter[] = [
  {
    id: 'ch1',
    bookId: 'b1',
    title: '第一章',
    order: 0,
    sourceFileName: 'a.txt',
    sourceFormat: 'txt',
    blocks: [{ id: 'blk1', type: 'paragraph', text: '传播学研究人类一切传播行为。拉斯韦尔提出了经典的5W模式。' }],
    structuredNoteMd: '',
    createdAt: 1000,
  },
  {
    id: 'ch2',
    bookId: 'b1',
    title: '第二章',
    order: 1,
    sourceFileName: 'a.txt',
    sourceFormat: 'txt',
    blocks: [{ id: 'blk2', type: 'paragraph', text: '沉默的螺旋理论强调意见气候对个体表达意愿的压力。' }],
    structuredNoteMd: '',
    createdAt: 1000,
  },
];

describe('High-Hit-Rate KV-Cache AI Pipeline & Wallet Fuse', () => {
  it('freezes byte-identical static system prefixes across distinct chapters', async () => {
    const db = new MemoryBookDatabase('test-ai-prefix-' + Date.now());
    const prefixes: string[] = [];
    const caller = vi.fn(async (_p, sys: string) => {
      prefixes.push(sys);
      return {
        text: JSON.stringify({
          structuredNoteMd: '- 要点',
          highlights: [{ sid: 'S01', span: '' }],
          flashcards: [{ front: '问', back: '答', sid: 'S01' }],
        }),
        inputTokens: 400,
        cachedInputTokens: prefixes.length > 1 ? 300 : 0,
        outputTokens: 120,
      };
    });

    const out = await runAiBatchForChapters({
      bookId: 'b1',
      chapters: sampleChapters,
      skill: BUILTIN_SKILLS[0],
      provider: mockProvider,
      database: db,
      caller,
    });

    expect(prefixes.length).toBe(2);
    expect(prefixes[0]).toBe(prefixes[1]);
    expect(prefixes[0]).toBe(buildFrozenSystemPrefix(BUILTIN_SKILLS[0]));
    expect(out.totalCachedTokens).toBe(300);

    // Re-running unchanged chapters MUST hit SHA-256 local cache at 0 API calls
    const out2 = await runAiBatchForChapters({
      bookId: 'b1',
      chapters: sampleChapters,
      skill: BUILTIN_SKILLS[0],
      provider: mockProvider,
      database: db,
      caller,
    });
    expect(caller).toHaveBeenCalledTimes(2);
    expect(out2.states.every((s) => s.status === 'cached')).toBe(true);

    await db.delete();
  });

  it('anchors [S01] highlights via exact, punctuation-normalized, and standalone fallback tiers', () => {
    const indexed = buildSentenceIndexedChapter(sampleChapters[0]);
    const resolved = resolveSentenceHighlights(
      'b1',
      'ch1',
      indexed.entries,
      [
        { sid: 'S01', span: '一切传播行为' },
        { sid: 'S02', span: '经典的 5W 模式' }, // whitespace drift normalized match
        { sid: 'S99', span: 'AI 归纳出的独立考点总结' }, // unanchored -> QA flashcard
      ],
      []
    );
    expect(resolved.highlights.length).toBe(2);
    expect(resolved.highlights[0].text).toBe('一切传播行为');
    expect(resolved.highlights[1].text).toBe('经典的5W模式');
    expect(resolved.flashcards.length).toBe(1);
    expect(resolved.flashcards[0].back).toBe('AI 归纳出的独立考点总结');
  });

  it('hard-stops via budget fuse and estimates task cost accurately', async () => {
    const db = new MemoryBookDatabase('test-ai-fuse-' + Date.now());
    const est = estimateBatchCost(sampleChapters, BUILTIN_SKILLS[0], mockProvider);
    expect(est.estimatedTotalTokens).toBeGreaterThan(0);
    expect(est.cachedPrefixTokens).toBeGreaterThan(0);

    const caller = vi.fn();
    const out = await runAiBatchForChapters({
      bookId: 'b1',
      chapters: sampleChapters,
      skill: BUILTIN_SKILLS[0],
      provider: { ...mockProvider, maxTokensPerTask: 50 },
      database: db,
      caller,
    });
    expect(out.haltedByFuse).toBe(true);
    expect(caller).not.toHaveBeenCalled();

    await db.delete();
  });

  it('includes imported GitHub SKILL.md packs and parses GitHub URLs/frontmatter source', () => {
    expect(BUILTIN_SKILLS.length).toBe(7);
    const ghSkills = BUILTIN_SKILLS.filter((s) => Boolean(s.sourceRepo));
    expect(ghSkills.length).toBe(4);
    expect(normalizeGitHubSkillUrl('Psykt47/anki-flashcard-skill')).toBe(
      'https://raw.githubusercontent.com/Psykt47/anki-flashcard-skill/main/SKILL.md'
    );
    expect(
      normalizeGitHubSkillUrl('https://github.com/obsidianmd/obsidian-skills/blob/main/plugins/obsidian/skills/obsidian-markdown/SKILL.md')
    ).toBe(
      'https://raw.githubusercontent.com/obsidianmd/obsidian-skills/main/plugins/obsidian/skills/obsidian-markdown/SKILL.md'
    );
    const parsed = parseSkillMarkdown(`---
name: 测试技能
description: 描述文本
metadata:
  version: 2.1.0
  source: https://github.com/Renakoni/note-organizer
---

正文规范`);
    expect(parsed.sourceRepo).toBe('Renakoni/note-organizer');
    expect(parsed.sourceUrl).toBe('https://github.com/Renakoni/note-organizer');
    expect(parsed.version).toBe('2.1.0');
  });

  it('strips leaked [Sxx] anchor IDs from notes and auto-highlights anchored key terms', () => {
    const dirty = [
      '- 一般定义 [S04]：以利他主义理念为指导。',
      '- 本质 [S05]：一种助人活动 (S41-S52)。',
      '- 职业特征 S08][S09]：专门提供社会服务。',
    ].join('\n');
    const clean = stripSentenceIdsFromNote(dirty);
    expect(clean).not.toMatch(/S04|S05|S41|S52|S08|S09/);
    expect(clean).toContain('- 一般定义：以利他主义理念为指导。');
    expect(clean).toContain('- 职业特征：专门提供社会服务。');

    const highlighted = autoHighlightNoteFromAnchored(clean, [
      { text: '利他主义理念' },
      { text: '助人活动' },
    ]);
    expect(highlighted).toContain('<span class="fmt-hl-teal">利他主义理念</span>');
    expect(highlighted).toContain('<span class="fmt-hl-teal">助人活动</span>');
  });
});
