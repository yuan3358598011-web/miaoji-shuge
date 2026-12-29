import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, CheckCircle, PencilSimple } from '@phosphor-icons/react';
import type { Book, Flashcard, FsrsRating } from '../../core/domain/types';
import { getAllRatingPreviews } from '../../core/memory/fsrs';
import { AntiIdleStudyTimer } from '../../core/analytics/studyTelemetry';
import { renderRichInlineTokens } from '../reader/RichTextInline';
import { stripSentenceIdsFromNote } from '../../core/ai/aiPipeline';
import { FlashcardEditorSheet } from './FlashcardEditorSheet';

export interface FlashcardSessionProps {
  cards: Flashcard[];
  books: Book[];
  onRateCard: (card: Flashcard, rating: FsrsRating) => void;
  onUpdateFlashcard?: (
    cardId: string,
    patch: { front: string; back: string; sourceExcerpt?: string }
  ) => Promise<void> | void;
  onDeleteFlashcard?: (cardId: string) => Promise<void> | void;
  onFinishSession: (summary: {
    activeSeconds: number;
    cardsReviewed: number;
    cardsPassed: number;
    bookIds: string[];
  }) => void;
  onJumpToSource: (bookId: string, chapterId: string) => void;
  onClose: () => void;
}

const RATING_KEY_HINTS: Record<FsrsRating, string> = {
  1: '1 / A',
  2: '2 / S',
  3: '3 / D',
  4: '4 / F',
};

const KEY_TO_RATING: Record<string, FsrsRating> = {
  '1': 1,
  a: 1,
  A: 1,
  ArrowLeft: 1,
  '2': 2,
  s: 2,
  S: 2,
  ArrowDown: 2,
  '3': 3,
  d: 3,
  D: 3,
  ArrowRight: 3,
  '4': 4,
  f: 4,
  F: 4,
  ArrowUp: 4,
};

export const FlashcardSession: React.FC<FlashcardSessionProps> = ({
  cards,
  books,
  onRateCard,
  onUpdateFlashcard,
  onDeleteFlashcard,
  onFinishSession,
  onJumpToSource,
  onClose,
}) => {
  const [sessionCards, setSessionCards] = useState<Flashcard[]>(cards);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [exitDir, setExitDir] = useState<-1 | 0 | 1>(0);
  const [pressedRating, setPressedRating] = useState<FsrsRating | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [passedCount, setPassedCount] = useState(0);
  const [activeSeconds, setActiveSeconds] = useState(0);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);

  useEffect(() => {
    setSessionCards(cards);
  }, [cards]);

  const timerRef = useRef<AntiIdleStudyTimer | null>(null);
  const pointerStartRef = useRef<number | null>(null);
  const finishedRef = useRef(false);

  const bookMap = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  const currentCard = sessionCards[index];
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

  const flushAndClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        const secs = timerRef.current?.tick() ?? activeSeconds;
        const bookIds = Array.from(new Set(sessionCards.map((c) => c.bookId)));
        onFinishSession({
          activeSeconds: secs,
          cardsReviewed: reviewedCount,
          cardsPassed: passedCount,
          bookIds,
        });
      }
      onClose();
    }, 340);
  }, [activeSeconds, sessionCards, isClosing, onClose, onFinishSession, passedCount, reviewedCount]);

  const handleRate = useCallback(
    (rating: FsrsRating) => {
      if (!currentCard || exitDir !== 0) return;
      timerRef.current?.recordInteraction();
      setPressedRating(rating);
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
        setPressedRating(null);
        setIndex((i) => i + 1);
      }, 340);
    },
    [currentCard, exitDir, onRateCard]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingCard) return;
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        flushAndClose();
        return;
      }

      if (isDone) {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          flushAndClose();
        }
        return;
      }

      if (exitDir !== 0) return;

      if (e.key === ' ') {
        e.preventDefault();
        timerRef.current?.recordInteraction();
        setFlipped((f) => !f);
        return;
      }

      if (e.key === 'Enter') {
        e.preventDefault();
        if (!flipped) {
          timerRef.current?.recordInteraction();
          setFlipped(true);
        } else {
          handleRate(3);
        }
        return;
      }

      const mappedRating = KEY_TO_RATING[e.key];
      if (mappedRating) {
        e.preventDefault();
        if (!flipped) {
          // Flip first when unflipped to prevent accidental blind ratings
          timerRef.current?.recordInteraction();
          setFlipped(true);
        } else {
          handleRate(mappedRating);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingCard, exitDir, flipped, flushAndClose, handleRate, isDone]);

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
      if (!flipped) {
        setFlipped(true);
        setDragX(0);
        return;
      }
      handleRate(delta > 0 ? 3 : 1);
      return;
    }
    setDragX(0);
  };

  const renderCardTextWithNowrapCloze = (raw: string, keyPrefix: string): React.ReactNode => {
    const cleaned = stripSentenceIdsFromNote(raw);
    const parts = cleaned.split(/(【\s*_{2,}\s*】)/g);
    if (parts.length === 1) {
      return renderRichInlineTokens(cleaned, keyPrefix);
    }
    return parts.map((part, idx) =>
      /^【\s*_{2,}\s*】$/.test(part) ? (
        <span
          key={`${keyPrefix}-clz-${idx}`}
          className="inline-block whitespace-nowrap px-1.5 mx-0.5 rounded-md font-medium"
          style={{
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          【 ____ 】
        </span>
      ) : (
        <React.Fragment key={`${keyPrefix}-seg-${idx}`}>
          {renderRichInlineTokens(part, `${keyPrefix}-s-${idx}`)}
        </React.Fragment>
      )
    );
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
          <span>退出</span>
          <span className="hidden sm:inline opacity-55 ml-0.5" style={{ fontSize: '13px' }}>
            Esc
          </span>
        </button>

        <div className="tabular-nums" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
          {isDone ? sessionCards.length : index + 1} / {sessionCards.length}
        </div>

        <div className="flex items-center gap-2">
          {!isDone && currentCard && (
            <button
              type="button"
              onClick={() => setEditingCard(currentCard)}
              aria-label="修正卡片"
              title="修正卡片"
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-full border-0 cursor-pointer"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '13px' }}
            >
              <PencilSimple size={18} />
              <span className="hidden sm:inline">修正卡片</span>
            </button>
          )}
          <div className="tabular-nums" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
            {Math.floor(activeSeconds / 60)}:{String(activeSeconds % 60).padStart(2, '0')}
          </div>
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
                    ? `translateX(${exitDir * 140}px) rotate(${exitDir * 7}deg)`
                    : `translateX(${dragX}px) rotate(${dragX * 0.03}deg)`,
                transition:
                  pointerStartRef.current === null
                    ? 'transform 380ms var(--ease-damped), opacity 320ms var(--ease-exit)'
                    : 'none',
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
                    className="font-serif-editorial text-center leading-relaxed overflow-y-auto my-auto whitespace-pre-line"
                    style={{ fontSize: '20px', color: 'var(--ink-primary)' }}
                  >
                    {renderCardTextWithNowrapCloze(currentCard.front, `fc-f-${currentCard.id}`)}
                  </div>
                  <span className="text-center" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                    <span className="sm:hidden">先尝试回忆，再点击下方显示答案</span>
                    <span className="hidden sm:inline">按空格或点击卡片翻面查看答案</span>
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
                      className="font-serif-editorial leading-relaxed whitespace-pre-line text-left"
                      style={{ fontSize: '17px', color: 'var(--ink-primary)' }}
                    >
                      {renderRichInlineTokens(stripSentenceIdsFromNote(currentCard.back), `fc-b-${currentCard.id}`)}
                    </div>
                    {currentCard.sourceExcerpt && (
                      <p
                        className="m-0 text-left leading-relaxed"
                        style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                      >
                        {renderRichInlineTokens(stripSentenceIdsFromNote(currentCard.sourceExcerpt), `fc-s-${currentCard.id}`)}
                      </p>
                    )}
                  </div>
                  <span className="text-center" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                    <span className="sm:hidden">选择下方掌握程度</span>
                    <span className="hidden sm:inline">按 1 至 4、A/S/D/F 或方向键评分，Enter 默认记住</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer: '显示答案' on front face to prevent blind ratings; 4 FSRS rating buttons after flip */}
      {!isDone && (
        <footer className="px-5 pb-4 max-w-lg w-full mx-auto">
          {!flipped ? (
            <button
              type="button"
              onClick={() => {
                timerRef.current?.recordInteraction();
                setFlipped(true);
              }}
              className="w-full h-12 rounded-2xl border-0 cursor-pointer font-medium active:opacity-85"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-ink)',
                fontSize: '16px',
              }}
            >
              显示答案
            </button>
          ) : (
            <div className="grid grid-cols-4 gap-2.5 animate-pop-in">
              {previews.map((p) => {
                const isDanger = p.rating === 1;
                const isGood = p.rating === 3;
                const isKeyPressed = pressedRating === p.rating;
                return (
                  <button
                    key={p.rating}
                    type="button"
                    onClick={() => handleRate(p.rating)}
                    className="py-3 px-2 rounded-2xl border-0 cursor-pointer flex flex-col items-center gap-0.5 active:opacity-85"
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
                      transform: isKeyPressed ? 'scale(0.94)' : 'scale(1)',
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
                    <span
                      className="hidden sm:inline tabular-nums mt-0.5"
                      style={{
                        fontSize: '13px',
                        opacity: isGood ? 0.65 : 0.48,
                      }}
                    >
                      {RATING_KEY_HINTS[p.rating]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </footer>
      )}

      <FlashcardEditorSheet
        open={Boolean(editingCard)}
        card={editingCard}
        onClose={() => setEditingCard(null)}
        onSave={async (cardId, patch) => {
          await onUpdateFlashcard?.(cardId, patch);
          setSessionCards((prev) =>
            prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c))
          );
          setEditingCard(null);
        }}
        onDelete={
          onDeleteFlashcard
            ? async (cardId) => {
                await onDeleteFlashcard(cardId);
                setSessionCards((prev) => prev.filter((c) => c.id !== cardId));
                setFlipped(false);
                setEditingCard(null);
              }
            : undefined
        }
      />
    </div>
  );
};
