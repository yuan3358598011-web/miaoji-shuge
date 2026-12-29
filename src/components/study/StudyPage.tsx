import React, { useMemo, useState } from 'react';
import { BookOpen, CaretRight, Cards, Play } from '@phosphor-icons/react';
import type {
  BentoWidgetConfig,
  Book,
  DiagnosticSnapshot,
  Flashcard,
  ReviewLog,
  StudySessionSlice,
} from '../../core/domain/types';
import { filterDueQueue } from '../../core/memory/fsrs';
import { StudyChart } from './StudyCharts';
import { StudyRecordSheet } from './StudyRecordSheet';

export interface StudyPageProps {
  books: Book[];
  cards: Flashcard[];
  slices: StudySessionSlice[];
  logs: ReviewLog[];
  bentoLayout: BentoWidgetConfig[];
  onChangeBentoLayout: (next: BentoWidgetConfig[]) => void;
  diagnostics: DiagnosticSnapshot | null;
  onRefreshDiagnostics?: () => Promise<void> | void;
  isRefreshingDiagnostics?: boolean;
  onStartDueReview: (bookId?: string) => void;
  onStartFullBookRecite: (bookId: string) => void;
}

export const StudyPage: React.FC<StudyPageProps> = ({
  books,
  cards,
  slices,
  logs,
  bentoLayout,
  onChangeBentoLayout,
  diagnostics,
  onRefreshDiagnostics,
  isRefreshingDiagnostics,
  onStartDueReview,
  onStartFullBookRecite,
}) => {
  const [recordOpen, setRecordOpen] = useState(false);

  const { totalHours, todayMinutes } = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    let totalSec = 0;
    let todaySec = 0;
    for (const s of slices) {
      totalSec += s.activeSeconds;
      if (s.dateKey === todayKey) todaySec += s.activeSeconds;
    }
    return {
      totalHours: (totalSec / 3600).toFixed(1),
      todayMinutes: Math.round(todaySec / 60),
    };
  }, [slices]);

  const dueCards = useMemo(() => filterDueQueue(cards), [cards]);

  const pinnedWidgets = useMemo(
    () =>
      [...bentoLayout]
        .filter((w) => w.pinnedToHome && w.visible)
        .sort((a, b) => a.order - b.order)
        .slice(0, 2),
    [bentoLayout]
  );

  return (
    <div className="max-w-3xl mx-auto px-5 pt-6 pb-36 space-y-6">
      {/* Page Title & Open-Canvas Study Duration Header (no heavy box cage) */}
      <section className="space-y-5 animate-choreo-item" style={{ animationDelay: '160ms' }}>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="m-0 font-bold tracking-tight" style={{ fontSize: '28px', color: 'var(--ink-primary)' }}>
              背书
            </h1>
            <div className="flex items-baseline gap-2 pt-1">
              <span
                className="font-bold tabular-nums leading-none"
                style={{ fontSize: '38px', color: 'var(--ink-primary)' }}
              >
                {totalHours}
              </span>
              <span style={{ fontSize: '15px', color: 'var(--ink-secondary)' }}>
                小时
              </span>
              <span className="ml-2 tabular-nums" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                今日已背 {todayMinutes} 分钟
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRecordOpen(true)}
            className="inline-flex items-center gap-1 px-3.5 h-9 rounded-full border-0 cursor-pointer shrink-0 mt-1"
            style={{
              background: 'var(--bg-surface)',
              border: '0.5px solid var(--hairline)',
              boxShadow: 'var(--card-shadow)',
              color: 'var(--ink-primary)',
              fontSize: '14px',
            }}
          >
            背书记录
            <CaretRight size={15} weight="regular" style={{ color: 'var(--ink-secondary)' }} />
          </button>
        </div>

        {pinnedWidgets.length > 0 && (
          <div
            className={`rounded-[14px] p-4 grid gap-5 animate-choreo-item ${pinnedWidgets.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}
            style={{
              background: 'var(--bg-surface)',
              border: '0.5px solid var(--hairline)',
              boxShadow: 'var(--card-shadow)',
              animationDelay: '240ms',
            }}
          >
            {pinnedWidgets.map((w) => (
              <div key={w.id} className="space-y-2 min-w-0">
                <div className="font-medium truncate" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  {w.title}
                </div>
                <StudyChart
                  widgetId={w.id}
                  books={books}
                  cards={cards}
                  slices={slices}
                  logs={logs}
                  compact
                />
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Part B: Primary FSRS due queue card + Full-book recitation list */}
      <section
        className="rounded-[14px] p-4 sm:p-5 flex items-center justify-between gap-4 animate-choreo-item"
        style={{
          background: 'var(--bg-surface)',
          border: '0.5px solid var(--hairline)',
          boxShadow: 'var(--card-shadow)',
          animationDelay: '360ms',
        }}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <Cards size={19} weight="regular" style={{ color: 'var(--ink-secondary)' }} />
            <h2 className="m-0 font-semibold" style={{ fontSize: '17px', color: 'var(--ink-primary)' }}>
              今日待复习
            </h2>
          </div>
          <p className="m-0 tabular-nums" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
            {dueCards.length > 0
              ? `当前有 ${dueCards.length} 张到期闪卡等待自测`
              : '今日到期闪卡已全部清空'}
          </p>
        </div>

        <button
          type="button"
          disabled={dueCards.length === 0}
          onClick={() => onStartDueReview()}
          className="inline-flex items-center gap-1.5 px-4 h-10 rounded-full border-0 font-medium cursor-pointer shrink-0 disabled:opacity-40"
          style={{
            background: 'var(--accent)',
            color: 'var(--accent-ink)',
            fontSize: '14px',
          }}
        >
          <Play size={15} weight="fill" />
          开始复习
        </button>
      </section>

      <section className="space-y-2.5 animate-choreo-item" style={{ animationDelay: '460ms' }}>
        <h2 className="m-0 font-semibold px-1" style={{ fontSize: '17px', color: 'var(--ink-primary)' }}>
          按书本复习与通背
        </h2>

        {books.length === 0 ? (
          <div
            className="rounded-[14px] p-6 text-center"
            style={{
              background: 'var(--bg-surface)',
              border: '0.5px solid var(--hairline)',
              boxShadow: 'var(--card-shadow)',
              fontSize: '14px',
              color: 'var(--ink-secondary)',
            }}
          >
            书架暂无书目，请先导入学习材料
          </div>
        ) : (
          <div
            className="rounded-[14px] overflow-hidden"
            style={{
              background: 'var(--bg-surface)',
              border: '0.5px solid var(--hairline)',
              boxShadow: 'var(--card-shadow)',
            }}
          >
            {books.map((book, idx) => {
              const bookDueCount = dueCards.filter((c) => c.bookId === book.id).length;
              return (
                <div
                  key={book.id}
                  className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 animate-choreo-item"
                  style={{
                    borderTop: idx === 0 ? 'none' : '0.5px solid var(--hairline)',
                    animationDelay: `${520 + Math.min(idx * 75, 420)}ms`,
                  }}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="font-serif-editorial font-medium truncate" style={{ fontSize: '16px', color: 'var(--ink-primary)' }}>
                      {book.title}
                    </div>
                    <div className="tabular-nums" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                      {book.chapterCount} 章 / {book.highlightCount} 处重点
                      {bookDueCount > 0 ? ` / ${bookDueCount} 张待复习` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                    {bookDueCount > 0 && (
                      <button
                        type="button"
                        onClick={() => onStartDueReview(book.id)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-full border-0 cursor-pointer shrink-0 font-medium whitespace-nowrap"
                        style={{
                          background: 'var(--accent-soft)',
                          color: 'var(--accent)',
                          fontSize: '13px',
                        }}
                      >
                        <Cards size={15} weight="regular" />
                        刷卡
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onStartFullBookRecite(book.id)}
                      className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full border-0 cursor-pointer shrink-0 whitespace-nowrap"
                      style={{
                        background: 'var(--bg-subtle)',
                        color: 'var(--ink-primary)',
                        fontSize: '13px',
                      }}
                    >
                      <BookOpen size={16} weight="regular" />
                      整书通背
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <StudyRecordSheet
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        books={books}
        cards={cards}
        slices={slices}
        logs={logs}
        bentoLayout={bentoLayout}
        onChangeBentoLayout={onChangeBentoLayout}
        diagnostics={diagnostics}
        onRefreshDiagnostics={onRefreshDiagnostics}
        isRefreshingDiagnostics={isRefreshingDiagnostics}
      />
    </div>
  );
};
