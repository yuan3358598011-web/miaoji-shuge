import type {
  AiCacheEntry,
  AiProviderConfig,
  Chapter,
  Flashcard,
  Highlight,
  SkillPackage,
} from '../domain/types';
import { db, type MemoryBookDatabase } from '../storage/db';
import { callProviderChat, type LlmCallResult } from './providers';

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const IMMUTABLE_OUTPUT_CONTRACT = `你必须严格返回一个合法 JSON 对象（不要包裹 Markdown 代码块以外的多余解释文字），字段定义如下：
{
  "structuredNoteMd": "基于本节内容整理的清爽讲义风 Markdown 笔记（用 ### 分模块，用「- **核心概念**：精炼解释」与必要的二维对比表呈现，禁止照抄大段原文；请直接用 ==核心重点== 标出本节最关键的得分点/关键词；严禁出现任何 [S01]、(S41-S52) 等句子编号！）",
  "highlights": [
    { "sid": "S01", "span": "可选：从该句原样截取的短重点词（留空表示整句）" }
  ],
  "flashcards": [
    { "front": "严格以 structuredNoteMd 的模块或核心概念为模板提问（如：### 模块名 · 核心概念是什么？）", "back": "直接对应 structuredNoteMd 的精炼要点回答（多要点可用换行和 - 分条，核心得分点用 ==重点== 标出，严禁出现任何 [Sxx] 编号）", "sid": "可选：对应句号如 S01" }
  ]
}
绝对规则：
1. highlights 数组里通过 sid 锚定原文句子（大纲/思维导图节点同样带 [Sxx] 编号，请务必从中提炼核心重点）；但 **structuredNoteMd 正文和 flashcards 的 front/back 中绝不允许出现任何 S01、S04、[S04]、(S41-S52) 等编号**！
2. structuredNoteMd 中必须使用 ==重点词== 主动划出关键得分点。
3. flashcards 必须以你生成的 structuredNoteMd 为模板，确保卡片背面的结构、术语与整理笔记完全一致。
4. 每次请求一次性产出整理笔记、重点和闪卡。`;

/**
 * 100% STATIC frozen system prefix to maximize provider KV-cache hit rate (50%–90% discount).
 * ZERO timestamps, book titles, or chapter numbers may ever enter this string.
 */
export function buildFrozenSystemPrefix(skill: SkillPackage): string {
  return `${IMMUTABLE_OUTPUT_CONTRACT}\n\n# 当前整理技能规范\n${skill.body.trim()}`;
}

export interface SentenceMapEntry {
  sid: string;
  blockId: string;
  text: string;
  blockStart: number;
  blockEnd: number;
}

/**
 * Tag every sentence inside chapter blocks with compact short IDs [S01], [S02]...
 */
export function buildSentenceIndexedChapter(chapter: Chapter): {
  taggedText: string;
  entries: SentenceMapEntry[];
} {
  const entries: SentenceMapEntry[] = [];
  const lines: string[] = [`章节标题：${chapter.title}`];
  let idx = 1;

  for (const blk of chapter.blocks) {
    if (blk.type === 'paragraph') {
      const text = blk.text;
      const splitRe = /[^。！？；\n]+[。！？；]?/g;
      let m: RegExpExecArray | null;
      while ((m = splitRe.exec(text)) !== null) {
        const raw = m[0];
        const trimmed = raw.trim();
        if (trimmed.length < 2) continue;
        const sid = `S${String(idx++).padStart(2, '0')}`;
        const leadingSpace = raw.indexOf(trimmed);
        entries.push({
          sid,
          blockId: blk.id,
          text: trimmed,
          blockStart: m.index + leadingSpace,
          blockEnd: m.index + leadingSpace + trimmed.length,
        });
        lines.push(`[${sid}] ${trimmed}`);
      }
    } else if (blk.type === 'list') {
      blk.items.forEach((it) => {
        const trimmed = it.trim();
        if (!trimmed) return;
        const sid = `S${String(idx++).padStart(2, '0')}`;
        entries.push({ sid, blockId: blk.id, text: trimmed, blockStart: 0, blockEnd: trimmed.length });
        lines.push(`[${sid}] ${trimmed}`);
      });
    } else if (blk.type === 'outline') {
      const walk = (nodes: typeof blk.items, depth: number) => {
        for (const n of nodes) {
          const trimmed = n.text.trim();
          if (trimmed) {
            const sid = `S${String(idx++).padStart(2, '0')}`;
            entries.push({ sid, blockId: n.id, text: trimmed, blockStart: 0, blockEnd: trimmed.length });
            lines.push(`${'  '.repeat(depth)}[${sid}] ${trimmed}`);
          }
          if (n.children.length > 0) walk(n.children, depth + 1);
        }
      };
      walk(blk.items, 0);
    } else if (blk.type === 'table') {
      lines.push(`表格：${blk.headers.join(' | ')}`);
      blk.rows.forEach((r) => lines.push(r.join(' | ')));
    } else if (blk.type === 'math') {
      lines.push(`公式：${blk.latex}`);
    }
  }

  return { taggedText: lines.join('\n'), entries };
}

function normalizeForMatch(s: string): string {
  return s.replace(/[\s，。、；：！？,.!?;:（）()「」『』“”"'《》—-]/g, '').toLowerCase();
}

function mapNormalizedSpanBack(rawText: string, normNeedle: string): { start: number; end: number } | null {
  if (!normNeedle) return null;
  const chars: Array<{ ch: string; rawIdx: number }> = [];
  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    if (!/[\s，。、；：！？,.!?;:（）()「」『』“”"'《》—-]/.test(ch)) {
      chars.push({ ch: ch.toLowerCase(), rawIdx: i });
    }
  }
  const joined = chars.map((c) => c.ch).join('');
  const pos = joined.indexOf(normNeedle);
  if (pos < 0) return null;
  return {
    start: chars[pos].rawIdx,
    end: chars[pos + normNeedle.length - 1].rawIdx + 1,
  };
}

export interface AnchoredAiPayload {
  highlights: Highlight[];
  flashcards: Flashcard[];
  unanchoredConvertedCount: number;
}

/**
 * 3-tier anchor resolution:
 * 1) Exact substring inside locked sentence [Sxx]
 * 2) Punctuation/whitespace normalized substring inside [Sxx]
 * 3) Whole-sentence fallback when span slightly drifted; otherwise convert to standalone QA Flashcard.
 */
export function resolveSentenceHighlights(
  bookId: string,
  chapterId: string,
  entries: SentenceMapEntry[],
  rawHighlights: Array<{ sid: string; span?: string }>,
  rawFlashcards: Array<{ front: string; back: string; sid?: string }>
): AnchoredAiPayload {
  const bySid = new Map(entries.map((e) => [e.sid.toUpperCase(), e]));
  const highlights: Highlight[] = [];
  const flashcards: Flashcard[] = [];
  let unanchoredConvertedCount = 0;

  for (const h of rawHighlights) {
    const entry = bySid.get((h.sid ?? '').toUpperCase().replace(/^\[|\]$/g, ''));
    const span = (h.span ?? '').trim();

    if (!entry) {
      if (span.length >= 2) {
        unanchoredConvertedCount++;
        flashcards.push({
          id: uid('fc'),
          bookId,
          chapterId,
          kind: 'qa',
          front: 'AI 提炼重点（未精确锚定原文）',
          back: span,
          stability: 1,
          difficulty: 5,
          elapsedDays: 0,
          scheduledDays: 0,
          reps: 0,
          lapses: 0,
          state: 'new',
          dueAt: Date.now(),
          createdAt: Date.now(),
        });
      }
      continue;
    }

    let startOffset = entry.blockStart;
    let endOffset = entry.blockEnd;
    let matchedText = entry.text;

    if (span) {
      const exactIdx = entry.text.indexOf(span);
      if (exactIdx >= 0) {
        startOffset = entry.blockStart + exactIdx;
        endOffset = startOffset + span.length;
        matchedText = span;
      } else {
        const normSpan = normalizeForMatch(span);
        const mapped = mapNormalizedSpanBack(entry.text, normSpan);
        if (mapped) {
          startOffset = entry.blockStart + mapped.start;
          endOffset = entry.blockStart + mapped.end;
          matchedText = entry.text.slice(mapped.start, mapped.end);
        } else {
          // Safe fallback: highlight whole sentence rather than losing anchor or mutating source text
          unanchoredConvertedCount++;
        }
      }
    }

    const hlId = uid('hl');
    highlights.push({
      id: hlId,
      bookId,
      chapterId,
      blockId: entry.blockId,
      text: matchedText,
      startOffset,
      endOffset,
      source: 'ai',
      sentenceId: entry.sid,
      createdAt: Date.now(),
    });
  }

  for (const fc of rawFlashcards) {
    if (!fc.front?.trim() || !fc.back?.trim()) continue;
    const entry = fc.sid ? bySid.get(fc.sid.toUpperCase().replace(/^\[|\]$/g, '')) : undefined;
    flashcards.push({
      id: uid('fc'),
      bookId,
      chapterId,
      kind: 'qa',
      front: fc.front.trim(),
      back: fc.back.trim(),
      sourceExcerpt: entry?.text,
      stability: 1,
      difficulty: 5,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      state: 'new',
      dueAt: Date.now(),
      createdAt: Date.now(),
    });
  }

  return { highlights, flashcards, unanchoredConvertedCount };
}

export function estimateTokensForText(text: string): number {
  // Practical mixed CJK/ASCII approximation: ~1.15 tokens per CJK char, ~0.3 per ASCII char
  let cjk = 0;
  let ascii = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 127) cjk++;
    else ascii++;
  }
  return Math.ceil(cjk * 1.15 + ascii * 0.3);
}

export interface TaskCostEstimate {
  chaptersCount: number;
  cachedPrefixTokens: number;
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedTotalTokens: number;
  estimatedCostCny: number;
}

export function estimateBatchCost(
  chapters: Chapter[],
  skill: SkillPackage,
  provider: AiProviderConfig
): TaskCostEstimate {
  const prefixTokens = estimateTokensForText(buildFrozenSystemPrefix(skill));
  let dynamicInput = 0;
  for (const ch of chapters) {
    dynamicInput += estimateTokensForText(buildSentenceIndexedChapter(ch).taggedText);
  }
  const firstPassInput = prefixTokens + dynamicInput;
  const cachedPrefixRepeat = chapters.length > 1 ? prefixTokens * (chapters.length - 1) : 0;
  const estimatedOutput = chapters.length * 650;
  const estimatedInputTokens = firstPassInput + cachedPrefixRepeat;

  const cost =
    (firstPassInput / 1_000_000) * provider.inputPricePerMillionCny +
    (cachedPrefixRepeat / 1_000_000) * provider.cachedInputPricePerMillionCny +
    (estimatedOutput / 1_000_000) * provider.outputPricePerMillionCny;

  return {
    chaptersCount: chapters.length,
    cachedPrefixTokens: cachedPrefixRepeat,
    estimatedInputTokens,
    estimatedOutputTokens: estimatedOutput,
    estimatedTotalTokens: estimatedInputTokens + estimatedOutput,
    estimatedCostCny: Number(cost.toFixed(4)),
  };
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Simple deterministic fallback hash for non-WebCrypto runtimes
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deterministically strips leaked sentence anchor IDs such as `[S04]`, `(S41-S52)`,
 * `（S01、S02）`, `[S08][S09]`, or `S08][S09` from user-facing structured notes and flashcards.
 */
export function stripSentenceIdsFromNote(raw: string): string {
  if (!raw) return '';
  return raw
    // Malformed chained IDs like `S08][S09]` first (before `[S09]` is stripped separately)
    .replace(/\s*\[?\s*S\d{1,4}(?:\s*\]\s*\[?\s*S\d{1,4})+\s*\]?/gi, '')
    // Bracketed single or range IDs: [S04], [S04, S05], [S41-S52]
    .replace(/\s*\[\s*S\d{1,4}(?:\s*[-–—~,、/]\s*S?\d{1,4})*\s*\]/gi, '')
    // Parenthesized IDs: (S41-S52), （S01、S02）, (S04)
    .replace(/\s*[（(]\s*S\d{1,4}(?:\s*[-–—~,、/]\s*S?\d{1,4})*\s*[)）]/gi, '')
    // Orphan half-bracketed IDs like `S08]` or `[S08`
    .replace(/\s*\[\s*S\d{1,4}(?=\s|[：:，。；！？]|$)/gi, '')
    .replace(/\s*S\d{1,4}\s*\]/gi, '')
    // Clean extra spaces before Chinese/English colons or punctuation
    .replace(/[ \t]+([：:，。；！？])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Ensures AI-generated structuredNoteMd always has key points highlighted inline using
 * AI-signature `<span class="fmt-hl-teal">...</span>` (or keeps existing `==...==` marks).
 */
export function autoHighlightNoteFromAnchored(
  noteMd: string,
  highlights: Array<{ text: string }>
): string {
  if (!noteMd) return '';
  // If AI already marked inline highlights, keep them as-is
  if (/==[^=\n]+==|<span class="fmt-hl-[a-z]+">/.test(noteMd)) {
    return noteMd;
  }
  const phrases = Array.from(
    new Set(
      highlights
        .map((h) => h.text.trim())
        .filter((t) => t.length >= 2 && t.length <= 22 && !/[|\n#]/.test(t))
    )
  ).sort((a, b) => b.length - a.length);

  if (phrases.length === 0) return noteMd;
  let out = noteMd;
  let applied = 0;
  for (const phrase of phrases) {
    if (applied >= 14) break;
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<!==|">)(${escaped})(?![^<]*</span>)`);
    if (re.test(out)) {
      out = out.replace(re, `<span class="fmt-hl-teal">$1</span>`);
      applied += 1;
    }
  }
  return out;
}

function parseAiJsonEnvelope(rawText: string): {
  structuredNoteMd: string;
  highlights: Array<{ sid: string; span?: string }>;
  flashcards: Array<{ front: string; back: string; sid?: string }>;
} {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  const parsed = JSON.parse(slice) as {
    structuredNoteMd?: string;
    highlights?: Array<{ sid: string; span?: string }>;
    flashcards?: Array<{ front: string; back: string; sid?: string }>;
  };
  return {
    structuredNoteMd:
      typeof parsed.structuredNoteMd === 'string'
        ? stripSentenceIdsFromNote(parsed.structuredNoteMd)
        : '',
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
    flashcards: Array.isArray(parsed.flashcards)
      ? parsed.flashcards.map((fc) => ({
          ...fc,
          front: stripSentenceIdsFromNote(fc.front ?? ''),
          back: stripSentenceIdsFromNote(fc.back ?? ''),
        }))
      : [],
  };
}

export interface ChapterRunProgress {
  chapterId: string;
  title: string;
  status: 'pending' | 'running' | 'cached' | 'done' | 'error' | 'aborted';
  message?: string;
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
}

export type ChatCaller = (
  provider: AiProviderConfig,
  systemPrefixFrozen: string,
  userMessage: string
) => Promise<LlmCallResult>;

/**
 * High-hit-rate batch runner:
 * - Freezes identical system prefix across every chapter call
 * - Dedupes unchanged chapters via SHA-256 local cache (0 tokens)
 * - Runs Chapter 1 first to warm provider KV-cache before concurrency-2 queue
 * - Hard-stops on task/daily budget fuse (never retries silently)
 */
export async function runAiBatchForChapters(params: {
  bookId: string;
  chapters: Chapter[];
  skill: SkillPackage;
  provider: AiProviderConfig;
  database?: MemoryBookDatabase;
  caller?: ChatCaller;
  signal?: AbortSignal;
  onProgress?: (states: ChapterRunProgress[]) => void;
}): Promise<{
  results: Map<string, { structuredNoteMd: string; highlights: Highlight[]; flashcards: Flashcard[]; contentHash: string }>;
  states: ChapterRunProgress[];
  totalTokensUsed: number;
  totalCachedTokens: number;
  haltedByFuse: boolean;
}> {
  const database = params.database ?? db;
  const caller = params.caller ?? callProviderChat;
  const systemPrefix = buildFrozenSystemPrefix(params.skill);
  const dateKey = new Date().toISOString().slice(0, 10);

  const states: ChapterRunProgress[] = params.chapters.map((ch) => ({
    chapterId: ch.id,
    title: ch.title,
    status: 'pending',
  }));
  const results = new Map<string, { structuredNoteMd: string; highlights: Highlight[]; flashcards: Flashcard[]; contentHash: string }>();

  let usedToday = (await database.aiUsage.get(dateKey)) ?? {
    id: dateKey,
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
    estimatedCostCny: 0,
    requests: 0,
    cacheHitsLocal: 0,
  };

  let taskTokens = 0;
  let taskCached = 0;
  let haltedByFuse = false;

  const notify = (): void => {
    params.onProgress?.(states.map((s) => ({ ...s })));
  };

  const processOne = async (idx: number): Promise<void> => {
    if (params.signal?.aborted) {
      states[idx].status = 'aborted';
      states[idx].message = '已手动中止任务';
      notify();
      return;
    }
    if (haltedByFuse) {
      states[idx].status = 'aborted';
      states[idx].message = '已触发预算熔断保护，停止后续调用';
      notify();
      return;
    }

    const ch = params.chapters[idx];
    const indexed = buildSentenceIndexedChapter(ch);
    const contentHash = await sha256Hex(`${indexed.taggedText}::${params.skill.rawMarkdown}::${params.provider.model}`);

    // 1) Local SHA-256 dedup cache (0 tokens!)
    const cached = await database.aiCache.get(contentHash);
    if (cached) {
      const anchored = resolveSentenceHighlights(params.bookId, ch.id, indexed.entries, cached.highlights, cached.flashcards);
      const cleanNote = autoHighlightNoteFromAnchored(
        stripSentenceIdsFromNote(cached.structuredNoteMd),
        anchored.highlights
      );
      results.set(ch.id, {
        structuredNoteMd: cleanNote,
        highlights: anchored.highlights,
        flashcards: anchored.flashcards,
        contentHash,
      });
      usedToday.cacheHitsLocal += 1;
      await database.aiUsage.put(usedToday);
      states[idx].status = 'cached';
      states[idx].message = '命中本地哈希缓存（0 消耗）';
      notify();
      return;
    }

    // 2) Pre-call hard wallet fuse check
    const estTokens = estimateTokensForText(systemPrefix) + estimateTokensForText(indexed.taggedText) + 650;
    const todayTotal = usedToday.inputTokens + usedToday.outputTokens;
    if (
      taskTokens + estTokens > params.provider.maxTokensPerTask ||
      todayTotal + estTokens > params.provider.dailyTokenBudget
    ) {
      haltedByFuse = true;
      states[idx].status = 'aborted';
      states[idx].message = '预估用量超出单次或每日 Token 熔断上限';
      notify();
      return;
    }

    // 3) Single compound request (NO silent retries!)
    states[idx].status = 'running';
    notify();
    try {
      const res = await caller(params.provider, systemPrefix, indexed.taggedText);
      const envelope = parseAiJsonEnvelope(res.text);
      const anchored = resolveSentenceHighlights(params.bookId, ch.id, indexed.entries, envelope.highlights, envelope.flashcards);
      const enrichedNote = autoHighlightNoteFromAnchored(envelope.structuredNoteMd, anchored.highlights);
      const cacheEntry: AiCacheEntry = {
        hash: contentHash,
        structuredNoteMd: enrichedNote,
        highlights: envelope.highlights,
        flashcards: envelope.flashcards,
        createdAt: Date.now(),
      };
      await database.aiCache.put(cacheEntry);

      results.set(ch.id, {
        structuredNoteMd: enrichedNote,
        highlights: anchored.highlights,
        flashcards: anchored.flashcards,
        contentHash,
      });

      const uncachedIn = Math.max(0, res.inputTokens - res.cachedInputTokens);
      const callCost =
        (uncachedIn / 1_000_000) * params.provider.inputPricePerMillionCny +
        (res.cachedInputTokens / 1_000_000) * params.provider.cachedInputPricePerMillionCny +
        (res.outputTokens / 1_000_000) * params.provider.outputPricePerMillionCny;

      taskTokens += res.inputTokens + res.outputTokens;
      taskCached += res.cachedInputTokens;
      usedToday = {
        ...usedToday,
        inputTokens: usedToday.inputTokens + res.inputTokens,
        cachedInputTokens: usedToday.cachedInputTokens + res.cachedInputTokens,
        outputTokens: usedToday.outputTokens + res.outputTokens,
        estimatedCostCny: Number((usedToday.estimatedCostCny + callCost).toFixed(5)),
        requests: usedToday.requests + 1,
      };
      await database.aiUsage.put(usedToday);

      states[idx].status = 'done';
      states[idx].inputTokens = res.inputTokens;
      states[idx].cachedInputTokens = res.cachedInputTokens;
      states[idx].outputTokens = res.outputTokens;
      states[idx].message = res.cachedInputTokens > 0
        ? `完成（缓存命中 ${Math.round((res.cachedInputTokens / Math.max(1, res.inputTokens)) * 100)}%）`
        : '完成';
      notify();
    } catch (err) {
      // Zero silent retries: stop chapter and surface exact error
      states[idx].status = 'error';
      states[idx].message = err instanceof Error ? err.message : '请求或 JSON 解析失败';
      notify();
    }
  };

  if (params.chapters.length > 0) {
    // Warm up provider prefix cache with Chapter 1 sequentially
    await processOne(0);

    // Process remaining chapters with controlled concurrency = 2
    const remaining = Array.from({ length: params.chapters.length - 1 }, (_, i) => i + 1);
    let cursor = 0;
    const worker = async (): Promise<void> => {
      while (cursor < remaining.length) {
        const nextIdx = remaining[cursor++];
        await processOne(nextIdx);
      }
    };
    await Promise.all([worker(), worker()]);
  }

  return {
    results,
    states,
    totalTokensUsed: taskTokens,
    totalCachedTokens: taskCached,
    haltedByFuse,
  };
}
