import type { Flashcard, FsrsRating, FsrsState } from '../domain/types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

export interface SchedulePreview {
  rating: FsrsRating;
  label: string;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  nextState: FsrsState;
  dueAt: number;
  intervalLabel: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatInterval(ms: number): string {
  if (ms < 60 * MIN_MS) return `${Math.max(1, Math.round(ms / MIN_MS))}分钟`;
  const days = ms / DAY_MS;
  if (days < 1) return `${Math.round(days * 24)}小时`;
  if (days < 30) return `${Math.round(days)}天`;
  if (days < 365) return `${(days / 30).toFixed(1)}个月`;
  return `${(days / 365).toFixed(1)}年`;
}

/**
 * Simplified FSRS v4/v5 memory stability scheduler guaranteeing strict monotonicity:
 * again < hard < good < easy.
 */
export function computeFsrsNext(card: Flashcard, rating: FsrsRating, now = Date.now()): SchedulePreview {
  const prevS = Math.max(0.2, card.stability || 1);
  const prevD = clamp(card.difficulty || 5, 1, 10);

  let nextS: number;
  let nextD: number;
  let nextState: FsrsState;
  let dueMs: number;
  let scheduledDays: number;

  if (rating === 1) {
    // Again: relapse -> short relearning step
    nextS = clamp(prevS * 0.35, 0.2, 365);
    nextD = clamp(prevD + 0.8, 1, 10);
    nextState = card.reps === 0 ? 'learning' : 'relearning';
    dueMs = 10 * MIN_MS;
    scheduledDays = 0;
  } else if (card.reps === 0) {
    // Initial review steps
    const initDays = rating === 2 ? 0.5 : rating === 3 ? 1 : 4;
    nextS = rating === 2 ? 0.8 : rating === 3 ? 1.8 : 4.5;
    nextD = clamp(prevD + (rating === 2 ? 0.3 : rating === 4 ? -0.6 : 0), 1, 10);
    nextState = rating === 2 ? 'learning' : 'review';
    dueMs = initDays * DAY_MS;
    scheduledDays = Math.max(1, Math.round(initDays));
  } else {
    // Subsequent review scaling
    const elapsed = Math.max(0.5, (now - (card.lastReviewedAt ?? now - DAY_MS)) / DAY_MS);
    const retrievability = Math.exp(-elapsed / Math.max(0.5, prevS));
    const difficultyFactor = 1.65 - (prevD - 1) * 0.08;
    const growth = 1 + Math.max(0.15, (1 - retrievability * 0.45) * difficultyFactor);

    if (rating === 2) {
      nextS = clamp(prevS * Math.max(1.15, growth * 0.65), 0.5, 3650);
      nextD = clamp(prevD + 0.25, 1, 10);
    } else if (rating === 3) {
      nextS = clamp(prevS * Math.max(1.6, growth), 1, 3650);
      nextD = clamp(prevD - 0.1, 1, 10);
    } else {
      nextS = clamp(prevS * Math.max(2.6, growth * 1.45), 3, 3650);
      nextD = clamp(prevD - 0.55, 1, 10);
    }

    // Desired retention ~90% -> interval ≈ S * ln(0.9) / (-1) ~ 0.9 * S rounded cleanly
    scheduledDays = Math.max(
      rating === 2 ? 1 : rating === 3 ? 2 : 4,
      Math.round(nextS)
    );
    dueMs = scheduledDays * DAY_MS;
    nextState = 'review';
  }

  const labelMap: Record<FsrsRating, string> = {
    1: '忘记',
    2: '模糊',
    3: '记住',
    4: '简单',
  };

  return {
    rating,
    label: labelMap[rating],
    stability: Number(nextS.toFixed(2)),
    difficulty: Number(nextD.toFixed(2)),
    scheduledDays,
    nextState,
    dueAt: now + dueMs,
    intervalLabel: formatInterval(dueMs),
  };
}

export function applyFsrsRating(card: Flashcard, rating: FsrsRating, now = Date.now()): Flashcard {
  const preview = computeFsrsNext(card, rating, now);
  const elapsedDays = card.lastReviewedAt
    ? Math.max(0, Number(((now - card.lastReviewedAt) / DAY_MS).toFixed(2)))
    : 0;
  return {
    ...card,
    stability: preview.stability,
    difficulty: preview.difficulty,
    elapsedDays,
    scheduledDays: preview.scheduledDays,
    reps: card.reps + 1,
    lapses: rating === 1 ? card.lapses + 1 : card.lapses,
    state: preview.nextState,
    dueAt: preview.dueAt,
    lastReviewedAt: now,
  };
}

export function getAllRatingPreviews(card: Flashcard, now = Date.now()): SchedulePreview[] {
  return ([1, 2, 3, 4] as FsrsRating[]).map((r) => computeFsrsNext(card, r, now));
}

export function filterDueQueue(cards: Flashcard[], now = Date.now(), bookId?: string): Flashcard[] {
  return cards
    .filter((c) => c.dueAt <= now && (!bookId || c.bookId === bookId))
    .sort((a, b) => a.dueAt - b.dueAt);
}
