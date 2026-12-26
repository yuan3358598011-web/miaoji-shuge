import { describe, expect, it } from 'vitest';
import { applyFsrsRating, computeFsrsNext, filterDueQueue } from '../memory/fsrs';
import { AntiIdleStudyTimer, computeRetentionCurves, IDLE_TIMEOUT_MS } from '../analytics/studyTelemetry';
import type { Flashcard } from '../domain/types';

const baseCard: Flashcard = {
  id: 'fc1',
  bookId: 'b1',
  chapterId: 'c1',
  kind: 'cloze',
  front: '【____】决定意识',
  back: '社会存在',
  stability: 2,
  difficulty: 5,
  elapsedDays: 1,
  scheduledDays: 1,
  reps: 1,
  lapses: 0,
  state: 'review',
  dueAt: 1000,
  lastReviewedAt: 1000 - 86400000,
  createdAt: 0,
};

describe('FSRS Scheduler & Anti-Idle Telemetry Engine', () => {
  it('produces strictly monotonic intervals across again < hard < good < easy', () => {
    const now = 10_000_000;
    const p1 = computeFsrsNext(baseCard, 1, now);
    const p2 = computeFsrsNext(baseCard, 2, now);
    const p3 = computeFsrsNext(baseCard, 3, now);
    const p4 = computeFsrsNext(baseCard, 4, now);
    expect(p1.dueAt).toBeLessThan(p2.dueAt);
    expect(p2.dueAt).toBeLessThan(p3.dueAt);
    expect(p3.dueAt).toBeLessThan(p4.dueAt);

    const updated = applyFsrsRating(baseCard, 3, now);
    expect(updated.reps).toBe(2);
    expect(filterDueQueue([updated], now).length).toBe(0);
    expect(filterDueQueue([updated], updated.dueAt + 1).length).toBe(1);
  });

  it('pauses active study seconds after 90 seconds of inactivity or backgrounding', () => {
    const timer = new AntiIdleStudyTimer(0);
    expect(timer.tick(30_000)).toBe(30);
    expect(timer.tick(IDLE_TIMEOUT_MS + 60_000)).toBe(90);
    timer.recordInteraction(IDLE_TIMEOUT_MS + 60_000);
    timer.setPaused(true, IDLE_TIMEOUT_MS + 70_000);
    expect(timer.tick(IDLE_TIMEOUT_MS + 120_000)).toBe(90);
  });

  it('computes dual retention curves overlaying empirical FSRS against Ebbinghaus', () => {
    const curves = computeRetentionCurves(
      [applyFsrsRating(baseCard, 4, 2_000_000)],
      [{ id: 'l1', cardId: 'fc1', bookId: 'b1', rating: 4, elapsedDays: 1, stabilityBefore: 2, stabilityAfter: 6, reviewedAt: 2_000_000 }]
    );
    expect(curves.length).toBe(7);
    expect(curves[0].ebbinghausPct).toBe(100);
    expect(curves[curves.length - 1].personalPct).toBeGreaterThan(curves[curves.length - 1].ebbinghausPct);
  });
});
