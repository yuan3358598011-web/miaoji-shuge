import type { Book, Chapter, Flashcard, Highlight, ReviewLog, StudySessionSlice } from './domain/types';
import { db, getSettings } from './storage/db';
import { BUILTIN_SKILLS } from './skills/skillEngine';
import { PROVIDER_PRESETS } from './ai/providers';

/**
 * Seeds starter books, skills, AI provider presets, and 14 days of realistic study history
 * ONLY when the local database is completely empty. Every item can be deleted by the user.
 */
export async function ensureStarterData(): Promise<void> {
  const settings = await getSettings(db);
  void settings;

  const existingSkillIds = new Set((await db.skills.toCollection().primaryKeys()) as string[]);
  const missingBuiltIns = BUILTIN_SKILLS.filter((s) => !existingSkillIds.has(s.id));
  if (missingBuiltIns.length > 0) {
    await db.skills.bulkPut(missingBuiltIns);
  }

  const providerCount = await db.providers.count();
  if (providerCount === 0) {
    await db.providers.bulkPut(
      PROVIDER_PRESETS.map((p, idx) => ({
        ...p,
        apiKey: '',
        isActive: idx === 0,
      }))
    );
  }

  const bookCount = await db.books.count();
  if (bookCount > 0) return;

  const now = Date.now();
  const dayMs = 86400000;

  const book1: Book = {
    id: 'starter-comm',
    title: '传播学概论 核心讲义',
    author: '示例教材（可随时删除）',
    tags: ['专业课', '考研'],
    origin: 'local',
    primaryFormat: 'pdf',
    coverVariant: 'ivory',
    sourceBlobIds: [],
    chapterCount: 2,
    highlightCount: 5,
    lastOpenedAt: now - 3600000,
    progressPct: 62,
    createdAt: now - 14 * dayMs,
    updatedAt: now - 3600000,
  };

  const book2: Book = {
    id: 'starter-econ',
    title: '微观经济学 大纲笔记',
    author: '幕布导入示例',
    tags: ['幕布', '大纲'],
    origin: 'mubu',
    primaryFormat: 'opml',
    coverVariant: 'linen',
    sourceBlobIds: [],
    chapterCount: 1,
    highlightCount: 2,
    lastOpenedAt: now - 2 * dayMs,
    progressPct: 45,
    createdAt: now - 10 * dayMs,
    updatedAt: now - 2 * dayMs,
  };

  const book3: Book = {
    id: 'starter-psy',
    title: '认知与记忆 阅读卡片',
    author: 'Obsidian 示例',
    tags: ['Obsidian', '认知科学'],
    origin: 'obsidian',
    primaryFormat: 'md',
    coverVariant: 'stone',
    sourceBlobIds: [],
    chapterCount: 1,
    highlightCount: 2,
    lastOpenedAt: now - 4 * dayMs,
    progressPct: 80,
    createdAt: now - 8 * dayMs,
    updatedAt: now - 4 * dayMs,
  };

  const ch1: Chapter = {
    id: 'starter-comm-ch1',
    bookId: book1.id,
    title: '第一章 传播过程与经典模式',
    order: 0,
    sourceFileName: '传播学概论.pdf',
    sourceFormat: 'pdf',
    blocks: [
      { id: 'sc-b1', type: 'heading', level: 2, text: '拉斯韦尔 5W 模式' },
      {
        id: 'sc-b2',
        type: 'paragraph',
        text: '传播学是研究人类一切传播行为和传播过程发生、发展的规律，以及传播与人和社会的关系的科学。1948年，拉斯韦尔提出了著名的5W模式，将传播过程分解为五个基本要素：谁（Who）、说什么（Says What）、通过什么渠道（In Which Channel）、对谁（To Whom）以及取得什么效果（With What Effect）。',
      },
      {
        id: 'sc-b3',
        type: 'table',
        headers: ['模式名称', '提出者', '核心特征', '局限性'],
        rows: [
          ['5W 线性模式', '拉斯韦尔', '首次明确五大研究领域', '缺少反馈机制'],
          ['香农-韦弗模式', '香农与韦弗', '引入噪音干扰概念', '偏向技术工程视角'],
          ['施拉姆循环模式', '施拉姆', '强调双向互动与反馈', '未区分地位差异'],
        ],
      },
      {
        id: 'sc-b4',
        type: 'paragraph',
        text: '与线性模式相比，控制论模式的核心在于引入了反馈机制，使传播者与受传者之间的信息流动形成闭合循环。',
      },
    ],
    structuredNoteMd: `## 第一章 传播过程与经典模式\n\n### 1. 研究对象\n- 人类一切传播行为及其与社会的关系。\n\n### 2. 三大基础模式对比\n- **5W 模式（拉斯韦尔）**：Who / Says What / Channel / To Whom / Effect，确立五大领域但缺反馈。\n- **香农-韦弗模式**：引入噪音干扰概念。\n- **施拉姆循环模式**：引入双向反馈机制，形成动态循环。`,
    createdAt: now - 14 * dayMs,
  };

  const ch2: Chapter = {
    id: 'starter-comm-ch2',
    bookId: book1.id,
    title: '第二章 议程设置与沉默的螺旋',
    order: 1,
    sourceFileName: '传播学概论.pdf',
    sourceFormat: 'pdf',
    blocks: [
      { id: 'sc2-b1', type: 'heading', level: 2, text: '议程设置功能假说' },
      {
        id: 'sc2-b2',
        type: 'paragraph',
        text: '麦库姆斯和肖提出的议程设置理论指出：大众传播往往不能决定人们对某一事件或意见的具体看法，但可以通过提供信息和安排相关议题来左右人们关注哪些事实和意见。',
      },
      {
        id: 'sc2-b3',
        type: 'paragraph',
        text: '沉默的螺旋理论由诺依曼提出，其核心前提是人们对社会孤立的恐惧，这会促使个体在感知到自己意见处于少数时选择沉默。',
      },
    ],
    structuredNoteMd: `## 第二章 议程设置与沉默的螺旋\n\n- **议程设置**：媒体不决定“怎么想”，而决定“想什么”。\n- **沉默的螺旋**：核心心理动因是对孤立的恐惧，形成强势意见越来越强、弱势意见趋于沉默的螺旋。`,
    createdAt: now - 12 * dayMs,
  };

  const chEcon: Chapter = {
    id: 'starter-econ-ch1',
    bookId: book2.id,
    title: '弹性理论与消费者均衡',
    order: 0,
    sourceFileName: '微观经济学.opml',
    sourceFormat: 'opml',
    blocks: [
      { id: 'se-b1', type: 'heading', level: 2, text: '需求价格弹性' },
      {
        id: 'se-b2',
        type: 'paragraph',
        text: '需求价格弹性衡量商品需求量对价格变动的敏感程度，其定义式为需求量变动百分比与价格变动百分比之比。',
      },
      { id: 'se-b3', type: 'math', latex: 'E_d = -\\frac{\\Delta Q / Q}{\\Delta P / P}', display: true },
      {
        id: 'se-b4',
        type: 'paragraph',
        text: '当商品富有弹性（Ed > 1）时，适当降价可以增加总收益；当商品缺乏弹性（Ed < 1）时，降价反而会导致总收益减少。',
      },
    ],
    structuredNoteMd: `## 弹性理论与消费者均衡\n- 富有弹性（Ed > 1）：薄利多销增加总收益。\n- 缺乏弹性（Ed < 1）：谷贱伤农，降价总收益下降。`,
    createdAt: now - 10 * dayMs,
  };

  const chPsy: Chapter = {
    id: 'starter-psy-ch1',
    bookId: book3.id,
    title: '主动回忆与间隔重复',
    order: 0,
    sourceFileName: '认知与记忆.md',
    sourceFormat: 'md',
    blocks: [
      { id: 'sp-b1', type: 'heading', level: 2, text: '提取练习效应' },
      {
        id: 'sp-b2',
        type: 'paragraph',
        text: '比起反复通读划线，主动回忆（如遮挡自测与闪卡提问）能在大脑中强化提取线索，显著延缓遗忘曲线下降速率。',
      },
      {
        id: 'sp-b3',
        type: 'paragraph',
        text: '间隔重复的核心原则是在信息即将被遗忘但尚未完全忘却的临界点安排下一次复习。',
      },
    ],
    structuredNoteMd: `## 主动回忆与间隔重复\n- 主动回忆效率远高于被动重读。\n- 间隔重复在记忆衰减临界点触发最稳固的长期留存。`,
    createdAt: now - 8 * dayMs,
  };

  const makeHighlight = (
    id: string,
    chapter: Chapter,
    blockId: string,
    text: string,
    source: Highlight['source'],
    createdAt: number
  ): Highlight => {
    const blk = chapter.blocks.find((b) => b.id === blockId);
    const fullText = blk && 'text' in blk ? blk.text : '';
    const idx = fullText.indexOf(text);
    const startOffset = idx >= 0 ? idx : 0;
    const endOffset = idx >= 0 ? idx + text.length : text.length;
    return {
      id,
      bookId: chapter.bookId,
      chapterId: chapter.id,
      blockId,
      text,
      startOffset,
      endOffset,
      source,
      createdAt,
    };
  };

  const highlights: Highlight[] = [
    makeHighlight('sh-1', ch1, 'sc-b2', '一切传播行为', 'rule', now - 13 * dayMs),
    makeHighlight('sh-2', ch1, 'sc-b2', '5W模式', 'rule', now - 13 * dayMs),
    makeHighlight('sh-3', ch1, 'sc-b4', '引入了反馈机制', 'manual', now - 12 * dayMs),
    makeHighlight('sh-4', ch2, 'sc2-b2', '左右人们关注哪些事实和意见', 'rule', now - 11 * dayMs),
    makeHighlight('sh-5', ch2, 'sc2-b3', '对社会孤立的恐惧', 'rule', now - 11 * dayMs),
    makeHighlight('sh-6', chEcon, 'se-b2', '需求量对价格变动的敏感程度', 'import', now - 9 * dayMs),
    makeHighlight('sh-7', chEcon, 'se-b4', '富有弹性（Ed > 1）', 'import', now - 9 * dayMs),
    makeHighlight('sh-8', chPsy, 'sp-b2', '主动回忆（如遮挡自测与闪卡提问）', 'import', now - 7 * dayMs),
    makeHighlight('sh-9', chPsy, 'sp-b3', '即将被遗忘但尚未完全忘却的临界点', 'import', now - 7 * dayMs),
  ];

  const flashcards: Flashcard[] = [
    {
      id: 'sfc-1', bookId: book1.id, chapterId: ch1.id, highlightId: 'sh-2',
      kind: 'qa', front: '简述拉斯韦尔 5W 模式的五个基本要素及其局限性。', back: 'Who（谁）、Says What（说什么）、Channel（渠道）、To Whom（对谁）、Effect（效果）。局限在于单向线性，缺少反馈机制。',
      sourceExcerpt: '1948年，拉斯韦尔提出了著名的5W模式。',
      stability: 3.2, difficulty: 4.5, elapsedDays: 2, scheduledDays: 3, reps: 2, lapses: 0, state: 'review', dueAt: now - 1800000, lastReviewedAt: now - 2 * dayMs, createdAt: now - 13 * dayMs,
    },
    {
      id: 'sfc-2', bookId: book1.id, chapterId: ch1.id, highlightId: 'sh-3',
      kind: 'cloze', front: '与线性模式相比，控制论模式的核心在于【 ______ 】。', back: '引入了反馈机制',
      stability: 1.5, difficulty: 5.8, elapsedDays: 1, scheduledDays: 1, reps: 2, lapses: 1, state: 'relearning', dueAt: now - 600000, lastReviewedAt: now - dayMs, createdAt: now - 12 * dayMs,
    },
    {
      id: 'sfc-3', bookId: book1.id, chapterId: ch2.id, highlightId: 'sh-5',
      kind: 'cloze', front: '沉默的螺旋理论的核心心理前提是人们【 ______ 】。', back: '对社会孤立的恐惧',
      stability: 2.1, difficulty: 5.1, elapsedDays: 1, scheduledDays: 2, reps: 1, lapses: 0, state: 'review', dueAt: now - 300000, lastReviewedAt: now - dayMs, createdAt: now - 11 * dayMs,
    },
    {
      id: 'sfc-4', bookId: book2.id, chapterId: chEcon.id, highlightId: 'sh-7',
      kind: 'qa', front: '当商品富有弹性（Ed > 1）时，降价对总收益有何影响？', back: '适当降价可以增加总收益（需求量增长幅度大于价格下降幅度）。',
      stability: 4.5, difficulty: 4.1, elapsedDays: 3, scheduledDays: 5, reps: 3, lapses: 0, state: 'review', dueAt: now + 2 * dayMs, lastReviewedAt: now - 2 * dayMs, createdAt: now - 9 * dayMs,
    },
    {
      id: 'sfc-5', bookId: book3.id, chapterId: chPsy.id, highlightId: 'sh-9',
      kind: 'cloze', front: '间隔重复的核心原则是在信息【 ______ 】安排下一次复习。', back: '即将被遗忘但尚未完全忘却的临界点',
      stability: 7.4, difficulty: 3.6, elapsedDays: 4, scheduledDays: 7, reps: 4, lapses: 0, state: 'review', dueAt: now + 4 * dayMs, lastReviewedAt: now - 3 * dayMs, createdAt: now - 7 * dayMs,
    },
  ];

  // Realistic 14-day study slices & review logs so Heatmap + Ebbinghaus Curve are alive immediately
  const dailyMins = [22, 35, 0, 48, 30, 52, 18, 42, 65, 28, 36, 0, 44, 38];
  const slices: StudySessionSlice[] = [];
  dailyMins.forEach((mins, idx) => {
    if (mins === 0) return;
    const d = new Date(now - (dailyMins.length - 1 - idx) * dayMs);
    const dateKey = d.toISOString().slice(0, 10);
    slices.push({
      id: `ssl-${idx}`,
      dateKey,
      bookId: idx % 3 === 0 ? book2.id : idx % 4 === 0 ? book3.id : book1.id,
      mode: idx % 2 === 0 ? 'flashcard' : 'recite',
      activeSeconds: mins * 60,
      cardsReviewed: Math.max(4, Math.round(mins * 0.6)),
      cardsPassed: Math.max(3, Math.round(mins * 0.5)),
      startedAt: d.getTime() - mins * 60000,
      endedAt: d.getTime(),
    });
  });

  const logs: ReviewLog[] = [
    { id: 'rl-1', cardId: 'sfc-1', bookId: book1.id, rating: 3, elapsedDays: 1, stabilityBefore: 1.8, stabilityAfter: 3.2, reviewedAt: now - 2 * dayMs },
    { id: 'rl-2', cardId: 'sfc-2', bookId: book1.id, rating: 1, elapsedDays: 1, stabilityBefore: 2.0, stabilityAfter: 1.5, reviewedAt: now - dayMs },
    { id: 'rl-3', cardId: 'sfc-4', bookId: book2.id, rating: 4, elapsedDays: 2, stabilityBefore: 2.1, stabilityAfter: 4.5, reviewedAt: now - 2 * dayMs },
    { id: 'rl-4', cardId: 'sfc-5', bookId: book3.id, rating: 4, elapsedDays: 3, stabilityBefore: 3.6, stabilityAfter: 7.4, reviewedAt: now - 3 * dayMs },
    { id: 'rl-5', cardId: 'sfc-3', bookId: book1.id, rating: 3, elapsedDays: 1, stabilityBefore: 1.2, stabilityAfter: 2.1, reviewedAt: now - dayMs },
  ];

  await db.books.bulkPut([book1, book2, book3]);
  await db.chapters.bulkPut([ch1, ch2, chEcon, chPsy]);
  await db.highlights.bulkPut(highlights);
  await db.flashcards.bulkPut(flashcards);
  await db.studySlices.bulkPut(slices);
  await db.reviewLogs.bulkPut(logs);
}
