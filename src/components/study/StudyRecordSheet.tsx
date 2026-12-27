import React, { useMemo } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowsClockwise,
  ArrowsInSimple,
  ArrowsOutSimple,
  DotsSixVertical,
  Eye,
  EyeSlash,
  PushPin,
  PushPinSlash,
  Pulse,
} from '@phosphor-icons/react';
import type {
  BentoWidgetConfig,
  Book,
  DiagnosticSnapshot,
  Flashcard,
  ReviewLog,
  StudySessionSlice,
} from '../../core/domain/types';
import { buildOfflineDiagnostics } from '../../core/analytics/studyTelemetry';
import { BottomSheet } from '../ui/BottomSheet';
import { StudyChart } from './StudyCharts';

export interface StudyRecordSheetProps {
  open: boolean;
  onClose: () => void;
  books: Book[];
  cards: Flashcard[];
  slices: StudySessionSlice[];
  logs: ReviewLog[];
  bentoLayout: BentoWidgetConfig[];
  onChangeBentoLayout: (next: BentoWidgetConfig[]) => void;
  diagnostics: DiagnosticSnapshot | null;
  onRefreshDiagnostics?: () => Promise<void> | void;
  isRefreshingDiagnostics?: boolean;
}

export const StudyRecordSheet: React.FC<StudyRecordSheetProps> = ({
  open,
  onClose,
  books,
  cards,
  slices,
  logs,
  bentoLayout,
  onChangeBentoLayout,
  diagnostics,
  onRefreshDiagnostics,
  isRefreshingDiagnostics = false,
}) => {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const sortedLayout = useMemo(
    () => [...bentoLayout].sort((a, b) => a.order - b.order),
    [bentoLayout]
  );

  const activeDiagnostics = useMemo(
    () => diagnostics ?? buildOfflineDiagnostics(books, cards, slices, logs),
    [diagnostics, books, cards, slices, logs]
  );

  const pinnedCount = sortedLayout.filter((w) => w.pinnedToHome).length;

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sortedLayout.findIndex((w) => w.id === active.id);
    const newIndex = sortedLayout.findIndex((w) => w.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const reordered = arrayMove(sortedLayout, oldIndex, newIndex).map((w, idx) => ({
      ...w,
      order: idx,
    }));
    onChangeBentoLayout(reordered);
  };

  const updateWidget = (id: BentoWidgetConfig['id'], patch: Partial<BentoWidgetConfig>) => {
    const next = sortedLayout.map((w) => {
      if (w.id !== id) return w;
      if (patch.pinnedToHome && !w.pinnedToHome && pinnedCount >= 2) {
        return w;
      }
      return { ...w, ...patch };
    });
    onChangeBentoLayout(next);
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="背书记录" detent="full">
      <div className="space-y-6">
        {/* Top cached AI/offline study diagnostics section */}
        <section
          className="pb-5"
          style={{ borderBottom: '0.5px solid var(--hairline)' }}
        >
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <div className="flex items-center gap-2">
              <Pulse size={18} weight="regular" style={{ color: 'var(--ink-secondary)' }} />
              <h3 className="m-0 font-semibold" style={{ fontSize: '16px', color: 'var(--ink-primary)' }}>
                {activeDiagnostics.source === 'ai' ? 'AI 学情诊断' : '离线学情诊断'}
              </h3>
            </div>
            {onRefreshDiagnostics && (
              <button
                type="button"
                onClick={() => onRefreshDiagnostics()}
                disabled={isRefreshingDiagnostics}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-0 cursor-pointer transition-opacity disabled:opacity-50"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--ink-primary)',
                  fontSize: '13px',
                }}
              >
                <ArrowsClockwise
                  size={15}
                  weight="regular"
                  className={isRefreshingDiagnostics ? 'animate-spin' : ''}
                />
                {isRefreshingDiagnostics ? '诊断中' : '刷新 AI 诊断'}
              </button>
            )}
          </div>

          <p className="m-0 mb-3 leading-relaxed" style={{ fontSize: '15px', color: 'var(--ink-primary)' }}>
            {activeDiagnostics.summary}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" style={{ fontSize: '13px' }}>
            <div>
              <div className="font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                薄弱环节
              </div>
              <ul className="m-0 pl-4 space-y-1" style={{ color: 'var(--ink-primary)' }}>
                {activeDiagnostics.weakAreas.map((area, i) => (
                  <li key={i}>{area}</li>
                ))}
              </ul>
            </div>
            <div>
              <div className="font-medium mb-1" style={{ color: 'var(--ink-secondary)' }}>
                复习建议
              </div>
              <ul className="m-0 pl-4 space-y-1" style={{ color: 'var(--ink-primary)' }}>
                {activeDiagnostics.advice.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Modular Bento chart cards */}
        <section>
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="m-0 font-semibold" style={{ fontSize: '16px', color: 'var(--ink-primary)' }}>
              学情看板
            </h3>
            <span style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              拖拽排序，最多固定 2 张到背书首页（已固定 {pinnedCount}/2）
            </span>
          </div>

          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={sortedLayout.map((w) => w.id)}
              strategy={rectSortingStrategy}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {sortedLayout.map((widget) => (
                  <SortableBentoCard
                    key={widget.id}
                    widget={widget}
                    pinnedCount={pinnedCount}
                    books={books}
                    cards={cards}
                    slices={slices}
                    logs={logs}
                    onUpdate={(patch) => updateWidget(widget.id, patch)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        </section>
      </div>
    </BottomSheet>
  );
};

interface SortableBentoCardProps {
  widget: BentoWidgetConfig;
  pinnedCount: number;
  books: Book[];
  cards: Flashcard[];
  slices: StudySessionSlice[];
  logs: ReviewLog[];
  onUpdate: (patch: Partial<BentoWidgetConfig>) => void;
}

const SortableBentoCard: React.FC<SortableBentoCardProps> = ({
  widget,
  pinnedCount,
  books,
  cards,
  slices,
  logs,
  onUpdate,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: widget.id });

  const style: React.CSSProperties = {
    transform: isDragging ? `${CSS.Transform.toString(transform) ?? ''} scale(1.02)` : CSS.Transform.toString(transform),
    transition,
    background: 'var(--bg-surface)',
    border: '0.5px solid var(--hairline)',
    boxShadow: isDragging ? '0 14px 28px -10px rgba(0,0,0,0.18)' : 'var(--card-shadow)',
    opacity: isDragging ? 0.9 : widget.visible ? 1 : 0.55,
    zIndex: isDragging ? 20 : undefined,
  };

  const canPin = widget.pinnedToHome || pinnedCount < 2;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`rounded-[14px] p-4 ${widget.span === 'full' ? 'sm:col-span-2' : 'sm:col-span-1'}`}
    >
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            aria-label={`拖拽排序 ${widget.title}`}
            {...attributes}
            {...listeners}
            className="p-1 rounded-lg border-0 bg-transparent cursor-grab active:cursor-grabbing flex items-center"
            style={{ color: 'var(--ink-tertiary)' }}
          >
            <DotsSixVertical size={18} weight="regular" />
          </button>
          <span className="font-medium truncate" style={{ fontSize: '15px', color: 'var(--ink-primary)' }}>
            {widget.title}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label={widget.pinnedToHome ? '取消固定到首页' : '固定到首页'}
            disabled={!canPin}
            onClick={() => onUpdate({ pinnedToHome: !widget.pinnedToHome })}
            className="w-8 h-8 rounded-full border-0 flex items-center justify-center cursor-pointer disabled:opacity-35"
            style={{
              background: widget.pinnedToHome ? 'var(--accent-soft)' : 'transparent',
              color: widget.pinnedToHome ? 'var(--accent)' : 'var(--ink-secondary)',
            }}
          >
            {widget.pinnedToHome ? (
              <PushPin size={16} weight="fill" />
            ) : (
              <PushPinSlash size={16} weight="regular" />
            )}
          </button>

          <button
            type="button"
            aria-label={widget.span === 'full' ? '切换为半宽' : '切换为全宽'}
            onClick={() => onUpdate({ span: widget.span === 'full' ? 'half' : 'full' })}
            className="w-8 h-8 rounded-full border-0 bg-transparent flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {widget.span === 'full' ? (
              <ArrowsInSimple size={16} weight="regular" />
            ) : (
              <ArrowsOutSimple size={16} weight="regular" />
            )}
          </button>

          <button
            type="button"
            aria-label={widget.visible ? '隐藏图表' : '显示图表'}
            onClick={() => onUpdate({ visible: !widget.visible })}
            className="w-8 h-8 rounded-full border-0 bg-transparent flex items-center justify-center cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {widget.visible ? (
              <Eye size={16} weight="regular" />
            ) : (
              <EyeSlash size={16} weight="regular" />
            )}
          </button>
        </div>
      </div>

      {widget.visible && (
        <div className="animate-pane-fade">
          <StudyChart
            widgetId={widget.id}
            books={books}
            cards={cards}
            slices={slices}
            logs={logs}
          />
        </div>
      )}
    </div>
  );
};
