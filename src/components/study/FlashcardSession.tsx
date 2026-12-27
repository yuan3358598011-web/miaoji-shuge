import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, CheckCircle } from '@phosphor-icons/react';
import type { Book, Flashcard, FsrsRating } from '../../core/domain/types';
import { getAllRatingPreviews } from '../../core/memory/fsrs';
import { AntiIdleStudyTimer } from '../../core/analytics/studyTelemetry';

export interface FlashcardSessionProps {
  cards: Flashcard[];
  books: Book[];
  onRateCard: (card: Flashcard, rating: FsrsRating) => void;
  onFinishSession: (summary: {
    activeSeconds: number;
    cardsReviewed: number;
    cardsPassed: number;
    bookIds: string[];
  }) => void;
  onJumpToSource: (bookId: string, chapterId: string) => void;
  onClose: () => void;
}

export const FlashcardSession: React.FC<FlashcardSessionProps> = ({
  cards,
  books,
  onRateCard,
  onFinishSession,
  onJumpToSource,
  onClose,
}) => {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [exitDir, setExitDir] = useState<-1 | 0 | 1>(0);
  const [isClosing, setIsClosing] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [passedCount, setPassedCount] = useState(0);
  const [activeSeconds, setActiveSeconds] = useState(0);

  const timerRef = useRef<AntiIdleStudyTimer | null>(null);
  const pointerStartRef = useRef<number | null>(null);
  const finishedRef = useRef(false);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  const currentCard = cards[index];
  const isDone = !currentCard;

  useEffect(() => {
    const timer = new AntiIdleStudyTimer();
    timerRef.current = timer;

    const onActivity = () => timer.recordInteraction();
    const onVisibility = () => timer.setPaused(document.hidden);

    window.addEventListener('pointerdown', onActivity);
    window.addEventListener('keydown', onActivity);
    document.addEventListener('visibilitychange', onVisibility);

    const interval = window.setInterval(() => {
      setActiveSeconds(timer.tick());
    }, 1000);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const flushAndClose = () => {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        const secs = timerRef.current?.tick() ?? activeSeconds;
        const bookIds = Array.from(new Set(cards.map((c) => c.bookId)));
        onFinishSession({
          activeSeconds: secs,
          cardsReviewed: reviewedCount,
          cardsPassed: passedCount,
          bookIds,
        });
      }
      onClose();
    }, 180);
  };

  const handleRate = (rating: FsrsRating) => {
    if (!currentCard || exitDir !== 0) return;
    timerRef.current?.recordInteraction();
    onRateCard(currentCard, rating);
    setReviewedCount((c) => c + 1);
    if (rating >= 3) {
      setPassedCount((c) => c + 1);
    }
    setExitDir(rating === 1 ? -1 : 1);
    window.setTimeout(() => {
      setFlipped(false);
      setDragX(0);
      setExitDir(0);
      setIndex((i) => i + 1);
    }, 170);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = e.clientX;
    timerRef.current?.recordInteraction();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartRef.current === null) return;
    setDragX(e.clientX - pointerStartRef.current);
  };

  const handlePointerUp = () => {
    if (pointerStartRef.current === null) return;
    const delta = dragX;
    pointerStartRef.current = null;
    if (Math.abs(delta) > 90 && currentCard) {
      handleRate(delta > 0 ? 3 : 1);
      return;
    }
    setDragX(0);
  };

  const previews = useMemo(
    () => (currentCard ? getAllRatingPreviews(currentCard) : []),
    [currentCard]
  );

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col pt-safe pb-safe ${isClosing ? 'animate-book-close' : 'animate-book-open'}`}
      style={{ background: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
    >
      {/* Top minimal bar */}
      <header className="flex items-center justify-between px-5 py-3">
        <button
          type="button"
          onClick={flushAndClose}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-0 cursor-pointer"
          style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '14px' }}
        >
          <ArrowLeft size={18} weight="regular" />
          退出
        </button>

        <div className="tabular-nums" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
          {isDone ? cards.length : index + 1} / {cards.length}
        </div>

        <div className="tabular-nums" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
          {Math.floor(activeSeconds / 60)}:{String(activeSeconds % 60).padStart(2, '0')}
        </div>
      </header>

      {/* Main card area */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 py-4 overflow-hidden">
        {isDone ? (
          <div className="text-center max-w-sm space-y-4 animate-pop-in">
            <CheckCircle size={48} weight="fill" style={{ color: 'var(--accent)' }} className="mx-auto" />
            <h2 className="m-0 font-semibold" style={{ fontSize: '22px' }}>
              本轮闪卡自测已完成
            </h2>
            <p className="m-0" style={{ fontSize: '15px', color: 'var(--ink-secondary)' }}>
              共复习 {reviewedCount} 张，记住 {passedCount} 张
            </p>
            <button
              type="button"
              onClick={flushAndClose}
              className="px-6 py-3 rounded-full border-0 font-medium cursor-pointer"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
            >
              返回背书
            </button>
          </div>
        ) : (
          <div className="w-full max-w-lg flex flex-col items-center gap-5">
            <div className="w-full flex items-center justify-between" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              <span className="truncate">{bookMap.get(currentCard.bookId) ?? '未知书目'}</span>
              <button
                type="button"
                onClick={() => onJumpToSource(currentCard.bookId, currentCard.chapterId)}
                className="inline-flex items-center gap-1 bg-transparent border-0 cursor-pointer shrink-0"
                style={{ color: 'var(--accent)', fontSize: '13px' }}
              >
                <BookOpen size={16} weight="regular" />
                查看原文
              </button>
            </div>

            <div
              key={currentCard.id}
              className="card-perspective w-full cursor-pointer select-none animate-card-deal"
              style={{
                height: '320px',
                opacity: exitDir !== 0 ? 0 : 1,
                transform:
                  exitDir !== 0
                    ? `translateX(${exitDir * 120}px) rotate(${exitDir * 6}deg)`
                    : `translateX(${dragX}px) rotate(${dragX * 0.03}deg)`,
                transition: pointerStartRef.current === null ? 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 170ms ease' : 'none',
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onClick={() => {
                if (Math.abs(dragX) < 8) setFlipped((f) => !f);
              }}
            >
              <div className={`card-inner relative w-full h-full ${flipped ? 'is-flipped' : ''}`}>
                {/* Front */}
                <div
                  className="card-face absolute inset-0 rounded-[20px] p-7 flex flex-col justify-between"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '0.5px solid var(--hairline)',
                    boxShadow: 'var(--book-shadow)',
                  }}
                >
                  <span style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                    正面问题
                  </span>
                  <div
                    className="font-serif-editorial text-center leading-relaxed overflow-y-auto my-auto"
                    style={{ fontSize: '20px', color: 'var(--ink-primary)' }}
                  >
                    {currentCard.front}
                  </div>
                  <span className="text-center" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                    点击翻面，或左右滑动快速评分
                  </span>
                </div>

                {/* Back */}
                <div
                  className="card-face card-back absolute inset-0 rounded-[20px] p-7 flex flex-col justify-between"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '0.5px solid var(--hairline)',
                    boxShadow: 'var(--book-shadow)',
                  }}
                >
                  <span style={{ fontSize: '13px', color: 'var(--accent)' }}>
                    背面答案
                  </span>
                  <div className="my-auto overflow-y-auto space-y-3">
                    <div
                      className="font-serif-editorial text-center leading-relaxed"
                      style={{ fontSize: '19px', color: 'var(--ink-primary)' }}
                    >
                      {currentCard.back}
                    </div>
                    {currentCard.sourceExcerpt && (
                      <p
                        className="m-0 text-center leading-relaxed"
                        style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}
                      >
                        {currentCard.sourceExcerpt}
                      </p>
                    )}
                  </div>
                  <span className="text-center" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                    选择下方记忆掌握度
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom 4 FSRS rating buttons */}
      {!isDone && (
        <footer className="px-5 pb-4 max-w-lg w-full mx-auto">
          <div className="grid grid-cols-4 gap-2.5">
            {previews.map((p) => {
              const isDanger = p.rating === 1;
              const isGood = p.rating === 3;
              return (
                <button
                  key={p.rating}
                  type="button"
                  onClick={() => handleRate(p.rating)}
                  className="py-3 px-2 rounded-2xl border-0 cursor-pointer flex flex-col items-center gap-0.5 transition-opacity active:opacity-80"
                  style={{
                    background: isGood
                      ? 'var(--accent)'
                      : isDanger
                        ? 'var(--danger-soft)'
                        : 'var(--bg-surface)',
                    color: isGood
                      ? 'var(--accent-ink)'
                      : isDanger
                        ? 'var(--danger)'
                        : 'var(--ink-primary)',
                    border: isGood ? 'none' : '0.5px solid var(--hairline)',
                  }}
                >
                  <span className="font-medium" style={{ fontSize: '15px' }}>
                    {p.label}
                  </span>
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: '13px',
                      opacity: isGood ? 0.9 : 0.72,
                    }}
                  >
                    {p.intervalLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </footer>
      )}
    </div>
  );
};
