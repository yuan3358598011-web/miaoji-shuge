import type {
  Book,
  DiagnosticSnapshot,
  Flashcard,
  ReviewLog,
  StudySessionSlice,
} from '../domain/types';

export const IDLE_TIMEOUT_MS = 90_000;

/**
 * Pure anti-idle study duration tracker:
 * accumulates seconds only while visible and within 90s of last user interaction.
 */
export class AntiIdleStudyTimer {
  private lastActivityAt: number;
  private lastTickAt: number;
  private activeSeconds = 0;
  private paused = false;

  constructor(now = Date.now()) {
    this.lastActivityAt = now;
    this.lastTickAt = now;
  }

  recordInteraction(now = Date.now()): void {
    this.lastActivityAt = now;
    this.lastTickAt = now;
  }

  setPaused(paused: boolean, now = Date.now()): void {
    this.paused = paused;
    this.lastTickAt = now;
  }

  tick(now = Date.now()): number {
    if (this.paused) {
      this.lastTickAt = now;
      return Math.round(this.activeSeconds);
    }
    const activeDeadline = this.lastActivityAt + IDLE_TIMEOUT_MS;
    if (this.lastTickAt < activeDeadline && now > this.lastTickAt) {
      const effectiveEnd = Math.min(now, activeDeadline);
      const delta = Math.max(0, (effectiveEnd - this.lastTickAt) / 1000);
      this.activeSeconds += delta;
    }
    this.lastTickAt = now;
    return Math.round(this.activeSeconds);
  }

  getActiveSeconds(): number {
    return Math.round(this.activeSeconds);
  }

  reset(now = Date.now()): void {
    this.activeSeconds = 0;
    this.lastActivityAt = now;
    this.lastTickAt = now;
  }
}

export interface RetentionPoint {
  day: number;
  ebbinghausPct: number;
  personalPct: number;
}

/**
 * Compute theoretical Ebbinghaus curve R(t) = e^(-t/S0) vs user's empirical FSRS retention.
 */
export function computeRetentionCurves(
  cards: Flashcard[],
  logs: ReviewLog[]
): RetentionPoint[] {
  const days = [0, 1, 2, 4, 7, 14, 30];
  const reviewed = cards.filter((c) => c.reps > 0);
  const avgStability = reviewed.length > 0
    ? reviewed.reduce((sum, c) => sum + Math.max(0.5, c.stability), 0) / reviewed.length
    : 2.2;

  const recentPassRate = logs.length > 0
    ? logs.filter((l) => l.rating >= 3).length / logs.length
    : 0.78;

  // Adjust personal effective stability gently using observed pass rate
  const personalStability = Math.max(1.2, avgStability * (0.75 + recentPassRate * 1.45));
  const theoreticalStability = 1.8;

  return days.map((day) => ({
    day,
    ebbinghausPct: Math.round(Math.exp(-day / theoreticalStability) * 100),
    personalPct: Math.round(Math.exp(-day / personalStability) * 100),
  }));
}

export interface HeatmapCell {
  dateKey: string;
  seconds: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export function buildHeatmapCells(slices: StudySessionSlice[], weeks = 12, now = new Date()): HeatmapCell[] {
  const totals = new Map<string, number>();
  for (const s of slices) {
    totals.set(s.dateKey, (totals.get(s.dateKey) ?? 0) + s.activeSeconds);
  }
  const totalDays = weeks * 7;
  const cells: HeatmapCell[] = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const sec = totals.get(key) ?? 0;
    const mins = sec / 60;
    const level: 0 | 1 | 2 | 3 | 4 = mins === 0 ? 0 : mins < 15 ? 1 : mins < 35 ? 2 : mins < 60 ? 3 : 4;
    cells.push({ dateKey: key, seconds: sec, level });
  }
  return cells;
}

export function buildDailyDurationSeries(slices: StudySessionSlice[], days = 7, now = new Date()): Array<{ label: string; minutes: number }> {
  const totals = new Map<string, number>();
  for (const s of slices) {
    totals.set(s.dateKey, (totals.get(s.dateKey) ?? 0) + s.activeSeconds);
  }
  const out: Array<{ label: string; minutes: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    out.push({
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      minutes: Math.round((totals.get(key) ?? 0) / 60),
    });
  }
  return out;
}

export function buildMasteryDistribution(cards: Flashcard[]): {
  mastered: number;
  learning: number;
  lapsed: number;
  fresh: number;
} {
  let mastered = 0;
  let learning = 0;
  let lapsed = 0;
  let fresh = 0;
  for (const c of cards) {
    if (c.reps === 0) fresh++;
    else if (c.state === 'relearning') lapsed++;
    else if (c.stability >= 6) mastered++;
    else learning++;
  }
  return { mastered, learning, lapsed, fresh };
}

export function buildBookTimeShare(slices: StudySessionSlice[], books: Book[]): Array<{ bookId: string; title: string; minutes: number; pct: number }> {
  const map = new Map<string, number>();
  let total = 0;
  for (const s of slices) {
    map.set(s.bookId, (map.get(s.bookId) ?? 0) + s.activeSeconds);
    total += s.activeSeconds;
  }
  const titleMap = new Map(books.map((b) => [b.id, b.title]));
  return Array.from(map.entries())
    .map(([bookId, sec]) => ({
      bookId,
      title: titleMap.get(bookId) ?? '已删除书目',
      minutes: Math.round(sec / 60),
      pct: total > 0 ? Math.round((sec / total) * 100) : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes);
}

export function buildOfflineDiagnostics(
  books: Book[],
  cards: Flashcard[],
  slices: StudySessionSlice[],
  logs: ReviewLog[]
): DiagnosticSnapshot {
  const totalMin = Math.round(slices.reduce((s, x) => s + x.activeSeconds, 0) / 60);
  const dueCount = cards.filter((c) => c.dueAt <= Date.now()).length;
  const passRate = logs.length > 0 ? Math.round((logs.filter((l) => l.rating >= 3).length / logs.length) * 100) : 0;
  const topLapsedBooks = books
    .map((b) => ({
      title: b.title,
      lapses: cards.filter((c) => c.bookId === b.id).reduce((s, c) => s + c.lapses, 0),
    }))
    .sort((a, b) => b.lapses - a.lapses)
    .slice(0, 2)
    .filter((x) => x.lapses > 0);

  return {
    id: 'latest',
    generatedAt: Date.now(),
    fingerprint: `${totalMin}-${logs.length}-${dueCount}`,
    source: 'offline',
    summary: `累计有效背书 ${(totalMin / 60).toFixed(1)} 小时，近阶段回忆正确率 ${logs.length > 0 ? `${passRate}%` : '待积累数据'}，当前待复习 ${dueCount} 张卡片。`,
    weakAreas: topLapsedBooks.length > 0
      ? topLapsedBooks.map((x) => `《${x.title}》累计遗忘重背 ${x.lapses} 次`)
      : ['当前暂无高频遗忘书目，保持现有复习节奏即可'],
    advice: [
      dueCount > 0 ? `优先清空今日到期的 ${dueCount} 张闪卡，趁记忆衰减前巩固。` : '今日到期队列已清空，建议开启一本教材进行整书通背。',
      '对连续忘记两次以上的概念，可在阅读器中改写为更简短的挖空锚点。',
    ],
  };
}
