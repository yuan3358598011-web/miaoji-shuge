export type SourceFormat = 'docx' | 'pdf' | 'pptx' | 'epub' | 'md' | 'txt' | 'opml' | 'html';
export type SourceOrigin = 'local' | 'mubu' | 'obsidian';
export type HighlightDensity = 'low' | 'medium' | 'high';
export type ThemeId = 'weread-ivory' | 'maps-mist' | 'apple-obsidian' | 'lychee-porcelain';

export interface OutlineNode {
  id: string;
  text: string;
  note?: string;
  children: OutlineNode[];
}

export type RichBlock =
  | { id: string; type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { id: string; type: 'paragraph'; text: string }
  | { id: string; type: 'list'; ordered: boolean; items: string[] }
  | { id: string; type: 'outline'; items: OutlineNode[] }
  | { id: string; type: 'table'; headers: string[]; rows: string[][] }
  | { id: string; type: 'image'; blobId: string; alt?: string; maskedDefault?: boolean }
  | { id: string; type: 'math'; latex: string; display: boolean };

export interface Chapter {
  id: string;
  bookId: string;
  title: string;
  order: number;
  sourceFileName: string;
  sourceFormat: SourceFormat;
  blocks: RichBlock[];
  structuredNoteMd: string;
  contentHash?: string;
  pdfPageRange?: [number, number];
  isScannedNoTextLayer?: boolean;
  aiProcessedAt?: number;
  aiSkillId?: string;
  createdAt: number;
}

export interface Book {
  id: string;
  title: string;
  author?: string;
  tags: string[];
  origin: SourceOrigin;
  primaryFormat: SourceFormat;
  coverVariant: 'ivory' | 'linen' | 'stone' | 'mist' | 'slate';
  customCoverBlobId?: string;
  sourceBlobIds: string[];
  chapterCount: number;
  highlightCount: number;
  lastOpenedAt: number;
  progressPct: number;
  createdAt: number;
  updatedAt: number;
}

export interface Highlight {
  id: string;
  bookId: string;
  chapterId: string;
  blockId: string;
  text: string;
  startOffset: number;
  endOffset: number;
  source: 'manual' | 'rule' | 'ai' | 'import';
  cellKey?: string;
  sentenceId?: string;
  createdAt: number;
}

export type FsrsRating = 1 | 2 | 3 | 4; // 1: again, 2: hard, 3: good, 4: easy
export type FsrsState = 'new' | 'learning' | 'review' | 'relearning';

export interface Flashcard {
  id: string;
  bookId: string;
  chapterId: string;
  highlightId?: string;
  kind: 'cloze' | 'qa';
  front: string;
  back: string;
  sourceExcerpt?: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: FsrsState;
  dueAt: number;
  lastReviewedAt?: number;
  createdAt: number;
}

export interface StudySessionSlice {
  id: string;
  dateKey: string; // YYYY-MM-DD
  bookId: string;
  mode: 'recite' | 'flashcard';
  activeSeconds: number;
  cardsReviewed: number;
  cardsPassed: number;
  startedAt: number;
  endedAt: number;
}

export interface ReviewLog {
  id: string;
  cardId: string;
  bookId: string;
  rating: FsrsRating;
  elapsedDays: number;
  stabilityBefore: number;
  stabilityAfter: number;
  reviewedAt: number;
}

export interface SkillPackage {
  id: string;
  name: string;
  description: string;
  rawMarkdown: string;
  body: string;
  version: string;
  builtIn: boolean;
  sourceRepo?: string; // e.g. 'Psykt47/anki-flashcard-skill'
  sourceUrl?: string;  // e.g. 'https://github.com/Psykt47/anki-flashcard-skill'
  updatedAt: number;
}

export type AiProtocol = 'openai' | 'anthropic' | 'gemini';

export interface AiProviderConfig {
  id: string;
  name: string;
  protocol: AiProtocol;
  baseUrl: string;
  apiKey: string;
  model: string;
  corsProxyUrl?: string;
  inputPricePerMillionCny: number;
  cachedInputPricePerMillionCny: number;
  outputPricePerMillionCny: number;
  maxTokensPerTask: number;
  dailyTokenBudget: number;
  isActive: boolean;
}

export interface AiUsageLedger {
  id: string; // YYYY-MM-DD
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  estimatedCostCny: number;
  requests: number;
  cacheHitsLocal: number;
}

export interface AiCacheEntry {
  hash: string;
  structuredNoteMd: string;
  highlights: Array<{ sid: string; span?: string }>;
  flashcards: Array<{ front: string; back: string; sid?: string }>;
  createdAt: number;
}

export type BentoWidgetId =
  | 'heatmap'
  | 'retentionCurve'
  | 'dailyDuration'
  | 'masteryRing'
  | 'bookShare'
  | 'topLapsed';

export interface BentoWidgetConfig {
  id: BentoWidgetId;
  title: string;
  visible: boolean;
  span: 'half' | 'full';
  pinnedToHome: boolean;
  order: number;
}

export interface DiagnosticSnapshot {
  id: string; // 'latest'
  generatedAt: number;
  fingerprint: string;
  source: 'offline' | 'ai';
  summary: string;
  weakAreas: string[];
  advice: string[];
}

export interface AppSettings {
  id: string; // 'singleton'
  theme: ThemeId;
  followSystemDark: boolean;
  readerFontFamily: 'serif' | 'sans';
  readerFontSize: number;
  highlightDensity: HighlightDensity;
  editorLocked?: boolean;
  activeSkillId: string;
  mubuShareProxy?: string;
  mubuToken?: string;
  obsidianRestUrl?: string;
  obsidianRestKey?: string;
  webdavUrl?: string;
  webdavUser?: string;
  webdavPassword?: string;
  cloudServerUrl?: string;
  cloudServerToken?: string;
  bentoLayout: BentoWidgetConfig[];
}

export const DEFAULT_BENTO_LAYOUT: BentoWidgetConfig[] = [
  { id: 'heatmap', title: '年度记忆热力图', visible: true, span: 'full', pinnedToHome: true, order: 0 },
  { id: 'retentionCurve', title: '记忆留存与艾宾浩斯对比', visible: true, span: 'full', pinnedToHome: true, order: 1 },
  { id: 'dailyDuration', title: '每日有效时长', visible: true, span: 'half', pinnedToHome: false, order: 2 },
  { id: 'masteryRing', title: '重点熟练度分布', visible: true, span: 'half', pinnedToHome: false, order: 3 },
  { id: 'bookShare', title: '各书投入占比', visible: true, span: 'half', pinnedToHome: false, order: 4 },
  { id: 'topLapsed', title: '高频易忘重点', visible: true, span: 'half', pinnedToHome: false, order: 5 },
];

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'singleton',
  theme: 'weread-ivory',
  followSystemDark: true,
  readerFontFamily: 'serif',
  readerFontSize: 18,
  highlightDensity: 'medium',
  editorLocked: false,
  activeSkillId: 'skill-general-textbook',
  obsidianRestUrl: 'http://127.0.0.1:27123',
  bentoLayout: DEFAULT_BENTO_LAYOUT,
};
