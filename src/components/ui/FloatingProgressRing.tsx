import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Stop, X } from '@phosphor-icons/react';

export interface GlobalProgressTask {
  kind: 'ai' | 'rule';
  active: boolean;
  label: string;
  done: number;
  total: number;
  notice?: string;
  onAbort?: () => void;
  onOpenDetails?: () => void;
}

interface FloatingProgressRingProps {
  task: GlobalProgressTask | null;
  onDismiss?: () => void;
}

/**
 * Persistent top-right Google Play-style circular progress ring.
 * Rendered via Portal above all views so it remains visible even when
 * ReaderView chrome is hidden or the user switches tabs.
 */
export const FloatingProgressRing: React.FC<FloatingProgressRingProps> = ({
  task,
  onDismiss,
}) => {
  const [expanded, setExpanded] = useState(false);

  if (!task) return null;

  const isDone = !task.active && Boolean(task.notice || (task.total > 0 && task.done >= task.total));
  const ratio = task.total > 0 ? Math.min(1, Math.max(0.08, task.done / task.total)) : task.active ? 0.25 : 1;
  const r = 13;
  const c = Math.PI * 2 * r;
  const dashOffset = c * (1 - ratio);
  const indeterminate = task.active && (task.total === 0 || task.done === 0);

  return createPortal(
    <div
      className="fixed z-[90] flex flex-col items-end gap-2"
      style={{
        top: 'max(60px, calc(env(safe-area-inset-top) + 54px))',
        right: 'max(14px, env(safe-area-inset-right))',
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-label={task.active ? `${task.label}进行中` : task.label}
        title={task.active ? `${task.label} · 点击查看或中止` : task.notice ?? task.label}
        className="relative w-10 h-10 rounded-full flex items-center justify-center cursor-pointer animate-pop-in"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--hairline)',
          color: 'var(--accent)',
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.08)',
        }}
      >
        <svg width="32" height="32" viewBox="0 0 32 32" className="absolute inset-0 m-auto">
          <circle cx="16" cy="16" r={r} fill="none" stroke="var(--hairline)" strokeWidth="2.4" />
          <circle
            cx="16"
            cy="16"
            r={r}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray={`${c}`}
            strokeDashoffset={`${dashOffset}`}
            className={indeterminate ? 'animate-ring-spin' : ''}
            style={{ transformOrigin: '16px 16px', transform: 'rotate(-90deg)' }}
          />
        </svg>
        {isDone ? (
          <Check size={14} weight="bold" />
        ) : (
          <span className="tabular-nums font-semibold" style={{ fontSize: '9px' }}>
            {task.total > 0 ? `${task.done}/${task.total}` : '…'}
          </span>
        )}
      </button>

      {expanded && (
        <div
          className="w-64 rounded-2xl p-3.5 animate-pop-in"
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            color: 'var(--ink-primary)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
          }}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold truncate" style={{ fontSize: '14px' }}>
                {task.label}
              </div>
              <div className="mt-0.5 leading-snug" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                {task.active
                  ? task.total > 0
                    ? `已完成 ${task.done}/${task.total} 章 · 切换页面仍会继续运行`
                    : '后台运行中 · 关闭面板不会中断'
                  : task.notice ?? '已完成'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setExpanded(false);
                if (!task.active) onDismiss?.();
              }}
              aria-label="收起进度"
              className="w-6 h-6 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer shrink-0"
              style={{ color: 'var(--ink-tertiary)' }}
            >
              <X size={14} />
            </button>
          </div>

          <div className="flex items-center justify-end gap-2 mt-3">
            {task.onOpenDetails && (
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  task.onOpenDetails?.();
                }}
                className="h-7 px-3 rounded-full border-0 cursor-pointer font-medium"
                style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '13px' }}
              >
                查看详情
              </button>
            )}
            {task.active && task.onAbort && (
              <button
                type="button"
                onClick={task.onAbort}
                className="inline-flex items-center gap-1 h-7 px-3 rounded-full border-0 cursor-pointer font-medium"
                style={{ background: 'var(--accent-soft)', color: 'var(--danger)', fontSize: '13px' }}
              >
                <Stop size={12} weight="fill" />
                <span>中止</span>
              </button>
            )}
            {!task.active && onDismiss && (
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onDismiss();
                }}
                className="h-7 px-3 rounded-full border-0 cursor-pointer font-medium"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '13px' }}
              >
                知道了
              </button>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};
