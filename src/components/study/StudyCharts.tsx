import React from 'react';
import type {
  BentoWidgetId,
  Book,
  Flashcard,
  ReviewLog,
  StudySessionSlice,
} from '../../core/domain/types';
import {
  buildBookTimeShare,
  buildDailyDurationSeries,
  buildHeatmapCells,
  buildMasteryDistribution,
  computeRetentionCurves,
} from '../../core/analytics/studyTelemetry';

export interface StudyChartProps {
  widgetId: BentoWidgetId;
  books: Book[];
  cards: Flashcard[];
  slices: StudySessionSlice[];
  logs: ReviewLog[];
  compact?: boolean;
}

export const StudyChart: React.FC<StudyChartProps> = ({
  widgetId,
  books,
  cards,
  slices,
  logs,
  compact = false,
}) => {
  switch (widgetId) {
    case 'heatmap':
      return <HeatmapChart slices={slices} compact={compact} />;
    case 'retentionCurve':
      return <RetentionCurveChart cards={cards} logs={logs} compact={compact} />;
    case 'dailyDuration':
      return <DailyDurationChart slices={slices} compact={compact} />;
    case 'masteryRing':
      return <MasteryRingChart cards={cards} compact={compact} />;
    case 'bookShare':
      return <BookShareChart slices={slices} books={books} compact={compact} />;
    case 'topLapsed':
      return <TopLapsedChart cards={cards} books={books} compact={compact} />;
    default:
      return null;
  }
};

const HeatmapChart: React.FC<{ slices: StudySessionSlice[]; compact: boolean }> = ({
  slices,
  compact,
}) => {
  const weeks = compact ? 10 : 14;
  const cells = buildHeatmapCells(slices, weeks);
  const cellSize = compact ? 10 : 13;
  const gap = compact ? 3 : 4;
  const width = weeks * (cellSize + gap);
  const height = 7 * (cellSize + gap);

  const levelFill = (level: 0 | 1 | 2 | 3 | 4) => {
    switch (level) {
      case 0:
        return 'var(--bg-subtle)';
      case 1:
        return 'color-mix(in srgb, var(--accent) 28%, var(--bg-subtle))';
      case 2:
        return 'color-mix(in srgb, var(--accent) 52%, var(--bg-subtle))';
      case 3:
        return 'color-mix(in srgb, var(--accent) 76%, var(--bg-subtle))';
      case 4:
        return 'var(--accent)';
    }
  };

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label="年度记忆热力图"
      >
        {cells.map((cell, idx) => {
          const col = Math.floor(idx / 7);
          const row = idx % 7;
          const x = col * (cellSize + gap);
          const y = row * (cellSize + gap);
          // Phase 1: lay down empty base tiles row by row from top to bottom after page slide settles
          const tileDelay = 240 + row * 68 + col * 24;
          // Phase 2: grow/bloom color from center inside each cell after its tile settles
          const colorDelay = tileDelay + 300;
          return (
            <g key={cell.dateKey}>
              <title>{`${cell.dateKey}: ${Math.round(cell.seconds / 60)} 分钟`}</title>
              <rect
                x={x}
                y={y}
                width={cellSize}
                height={cellSize}
                rx={3}
                fill="var(--bg-subtle)"
                className="animate-heatmap-cell"
                style={{ animationDelay: `${tileDelay}ms` }}
              />
              {cell.level > 0 && (
                <rect
                  x={x}
                  y={y}
                  width={cellSize}
                  height={cellSize}
                  rx={3}
                  fill={levelFill(cell.level)}
                  className="animate-heatmap-color"
                  style={{ animationDelay: `${colorDelay}ms` }}
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const RetentionCurveChart: React.FC<{
  cards: Flashcard[];
  logs: ReviewLog[];
  compact: boolean;
}> = ({ cards, logs, compact }) => {
  const points = computeRetentionCurves(cards, logs);
  const width = 320;
  const height = compact ? 120 : 168;
  const padL = compact ? 18 : 48;
  const padR = 20;
  const padT = compact ? 16 : 26;
  const padB = compact ? 26 : 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const xFor = (idx: number) => padL + (idx / Math.max(1, points.length - 1)) * plotW;
  const yFor = (pct: number) => padT + ((100 - pct) / 100) * plotH;

  const personalPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.personalPct).toFixed(1)}`)
    .join(' ');
  const ebbinghausPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xFor(i).toFixed(1)} ${yFor(p.ebbinghausPct).toFixed(1)}`)
    .join(' ');

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block"
        role="img"
        aria-label="记忆留存与艾宾浩斯对比"
      >
        {[0, 50, 100].map((pct) => (
          <g key={pct}>
            <line
              x1={padL}
              y1={yFor(pct)}
              x2={width - padR}
              y2={yFor(pct)}
              stroke="var(--hairline)"
              strokeWidth="1"
            />
            {!compact && (
              <text
                x={padL - 6}
                y={yFor(pct) + 4}
                textAnchor="end"
                fill="var(--ink-tertiary)"
                fontSize="13"
              >
                {pct}%
              </text>
            )}
          </g>
        ))}

        <path
          d={ebbinghausPath}
          fill="none"
          stroke="var(--ink-tertiary)"
          strokeWidth="1.75"
          strokeDasharray="4 4"
          className="animate-pane-fade"
          style={{ animationDelay: '260ms' }}
        />
        <path
          d={personalPath}
          pathLength={1}
          className="animate-chart-line"
          style={{ animationDelay: '340ms' }}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {points.map((p, i) => (
          <g key={p.day}>
            <circle
              cx={xFor(i)}
              cy={yFor(p.personalPct)}
              r={compact ? 2.5 : 3.5}
              fill="var(--accent)"
              className="animate-chart-dot"
              style={{ animationDelay: `${420 + i * 110}ms` }}
            />
            <text
              x={xFor(i)}
              y={height - 4}
              textAnchor="middle"
              fill="var(--ink-secondary)"
              fontSize="13"
            >
              {p.day}d
            </text>
          </g>
        ))}
      </svg>
      {!compact && (
        <div
          className="flex items-center gap-4 mt-1.5 animate-pane-fade"
          style={{ fontSize: '13px', color: 'var(--ink-secondary)', animationDelay: '520ms' }}
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 rounded-full" style={{ background: 'var(--accent)' }} />
            个人 FSRS 留存
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block w-3 h-0 border-t-2 border-dashed"
              style={{ borderColor: 'var(--ink-tertiary)' }}
            />
            艾宾浩斯基线
          </span>
        </div>
      )}
    </div>
  );
};

const DailyDurationChart: React.FC<{ slices: StudySessionSlice[]; compact: boolean }> = ({
  slices,
  compact,
}) => {
  const data = buildDailyDurationSeries(slices, compact ? 5 : 7);
  const maxMin = Math.max(15, ...data.map((d) => d.minutes));
  const width = 280;
  const height = compact ? 96 : 130;
  const padB = 24;
  const padT = 10;
  const plotH = height - padT - padB;
  const barW = Math.floor((width - 16) / data.length) - 8;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block"
      role="img"
      aria-label="每日有效时长"
    >
      {data.map((d, i) => {
        const x = 8 + i * ((width - 16) / data.length) + 4;
        const barH = Math.max(3, (d.minutes / maxMin) * plotH);
        const y = padT + (plotH - barH);
        return (
          <g key={d.label}>
            <rect
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={4}
              className="animate-chart-bar"
              style={{ animationDelay: `${300 + i * 85}ms` }}
              fill={d.minutes > 0 ? 'var(--accent)' : 'var(--bg-subtle)'}
            >
              <title>{`${d.label}: ${d.minutes} 分钟`}</title>
            </rect>
            <text
              x={x + barW / 2}
              y={height - 4}
              textAnchor="middle"
              fill="var(--ink-secondary)"
              fontSize="13"
            >
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

const MasteryRingChart: React.FC<{ cards: Flashcard[]; compact: boolean }> = ({
  cards,
  compact,
}) => {
  const dist = buildMasteryDistribution(cards);
  const total = Math.max(1, dist.mastered + dist.learning + dist.lapsed + dist.fresh);
  const segments = [
    { label: '已掌握', count: dist.mastered, color: 'var(--accent)' },
    { label: '学习中', count: dist.learning, color: 'color-mix(in srgb, var(--accent) 45%, var(--bg-subtle))' },
    { label: '易忘重背', count: dist.lapsed, color: 'var(--danger)' },
    { label: '未开始', count: dist.fresh, color: 'var(--bg-subtle)' },
  ];

  const size = compact ? 84 : 104;
  const stroke = compact ? 10 : 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  return (
    <div className="flex items-center gap-4">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0 -rotate-90"
        role="img"
        aria-label="重点熟练度分布"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--bg-subtle)"
          strokeWidth={stroke}
        />
        {segments.map((seg, i) => {
          if (seg.count === 0) return null;
          const len = (seg.count / total) * c;
          const dashOffset = -offset;
          offset += len;
          return (
            <circle
              key={seg.label}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={seg.color}
              strokeWidth={stroke}
              strokeDasharray={`${len} ${c - len}`}
              strokeDashoffset={dashOffset}
              className="animate-chart-ring"
              style={{ animationDelay: `${280 + i * 110}ms` }}
            />
          );
        })}
      </svg>
      <div className="flex-1 min-w-0 space-y-1">
        {segments.map((seg, i) => (
          <div
            key={seg.label}
            className="flex items-center justify-between gap-2 animate-choreo-item"
            style={{ fontSize: '13px', color: 'var(--ink-secondary)', animationDelay: `${360 + i * 85}ms` }}
          >
            <span className="inline-flex items-center gap-1.5 truncate">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: seg.color }} />
              {seg.label}
            </span>
            <span className="tabular-nums font-medium" style={{ color: 'var(--ink-primary)' }}>
              {seg.count}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

const BookShareChart: React.FC<{
  slices: StudySessionSlice[];
  books: Book[];
  compact: boolean;
}> = ({ slices, books, compact }) => {
  const shares = buildBookTimeShare(slices, books).slice(0, compact ? 3 : 5);
  if (shares.length === 0) {
    return (
      <p className="m-0 py-3" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
        暂无各书投入记录
      </p>
    );
  }
  return (
    <div className="space-y-2.5">
      {shares.map((item, i) => (
        <div
          key={item.bookId}
          className="space-y-1 animate-choreo-item"
          style={{ animationDelay: `${260 + i * 95}ms` }}
        >
          <div className="flex items-center justify-between gap-2" style={{ fontSize: '13px' }}>
            <span className="truncate" style={{ color: 'var(--ink-primary)' }}>
              {item.title}
            </span>
            <span className="tabular-nums shrink-0" style={{ color: 'var(--ink-secondary)' }}>
              {item.minutes} 分钟 ({item.pct}%)
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
            <div
              className="h-full rounded-full animate-chart-bar-h"
              style={{
                width: `${Math.max(4, item.pct)}%`,
                background: 'var(--accent)',
                animationDelay: `${380 + i * 110}ms`,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

const TopLapsedChart: React.FC<{
  cards: Flashcard[];
  books: Book[];
  compact: boolean;
}> = ({ cards, books, compact }) => {
  const bookMap = new Map(books.map((b) => [b.id, b.title]));
  const lapsed = cards
    .filter((c) => c.lapses > 0)
    .sort((a, b) => b.lapses - a.lapses)
    .slice(0, compact ? 2 : 4);

  if (lapsed.length === 0) {
    return (
      <p className="m-0 py-3" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
        暂无高频遗忘重点
      </p>
    );
  }

  return (
    <div>
      {lapsed.map((card, idx) => (
        <div
          key={card.id}
          className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3 animate-choreo-item"
          style={{
            borderTop: idx === 0 ? 'none' : '0.5px solid var(--hairline)',
            animationDelay: `${260 + idx * 95}ms`,
          }}
        >
          <div className="min-w-0">
            <div className="truncate font-medium" style={{ fontSize: '14px', color: 'var(--ink-primary)' }}>
              {card.front}
            </div>
            <div className="truncate" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              {bookMap.get(card.bookId) ?? '未知书目'}
            </div>
          </div>
          <span
            className="tabular-nums shrink-0 font-medium"
            style={{ fontSize: '13px', color: 'var(--danger)' }}
          >
            遗忘 {card.lapses} 次
          </span>
        </div>
      ))}
    </div>
  );
};
