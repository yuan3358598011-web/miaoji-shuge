import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  hideBelowLg?: boolean;
}

interface SegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  ariaLabel?: string;
}

/**
 * Apple / WeRead physical segmented control with spring-animated sliding active pill.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'sm',
  fullWidth = false,
  ariaLabel,
}: SegmentedControlProps<T>): React.ReactElement {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [thumb, setThumb] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const measure = useCallback(() => {
    const activeBtn = buttonRefs.current[value];
    if (!activeBtn || activeBtn.offsetWidth === 0) return;
    setThumb({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measure, options.length]);

  const heightCls = size === 'md' ? 'h-9' : 'h-8';
  const fontSize = size === 'md' ? '14px' : '13px';
  const paddingCls = size === 'md' ? 'px-4' : 'px-3.5';

  return (
    <div
      ref={containerRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`relative p-0.5 rounded-full items-center ${fullWidth ? 'flex w-full' : 'inline-flex'}`}
      style={{ background: 'var(--bg-subtle)' }}
    >
      {/* Physical gliding capsule thumb */}
      {thumb.ready && (
        <span
          aria-hidden="true"
          className="absolute top-0.5 bottom-0.5 left-0 rounded-full pointer-events-none"
          style={{
            width: `${thumb.width}px`,
            transform: `translateX(${thumb.left}px)`,
            background: 'var(--bg-surface)',
            boxShadow: '0 1px 3px rgba(0, 0, 0, 0.09), 0 0.5px 0 rgba(0, 0, 0, 0.04)',
            transition: 'transform 300ms cubic-bezier(0.22, 1.2, 0.36, 1), width 300ms cubic-bezier(0.22, 1.2, 0.36, 1)',
          }}
        />
      )}

      {options.map((item) => {
        const active = value === item.id;
        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`no-press-scale relative z-10 ${item.hideBelowLg ? 'hidden lg:inline-flex' : 'inline-flex'} ${
              fullWidth ? 'flex-1' : ''
            } items-center justify-center ${paddingCls} ${heightCls} rounded-full border-0 bg-transparent cursor-pointer whitespace-nowrap transition-colors duration-200`}
            style={{
              fontSize,
              fontWeight: active ? 600 : 400,
              color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
            }}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
