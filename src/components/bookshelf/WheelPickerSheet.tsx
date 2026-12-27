import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BottomSheet } from '../ui/BottomSheet';

export type ShelfFilter = 'all' | 'recent' | 'local' | 'mubu' | 'obsidian';

export interface WheelOption {
  id: string;
  label: string;
}

const SLOT_HEIGHT = 40;
const STAGE_HEIGHT = 216;
const RADIUS = 96;
const ANGLE_STEP = 22; // degrees per slot around the 3D cylinder

interface DrumWheelColumnProps {
  label: string;
  options: WheelOption[];
  value: string;
  onChange: (id: string) => void;
}

/**
 * True 3D cylindrical rotary drum picker modeled on iOS UIPickerView / HarmonyOS TextPicker.
 * Uses continuous floating-point cylinder angle driven by pointer drag (1:1 + rubber-band),
 * velocity inertia, wheel detents, tap-to-spin, and keyboard Arrow keys.
 */
const DrumWheelColumn: React.FC<DrumWheelColumnProps> = ({ label, options, value, onChange }) => {
  const initialIdx = Math.max(0, options.findIndex((o) => o.id === value));
  const [pos, setPos] = useState(initialIdx);

  const posRef = useRef(initialIdx);
  const velRef = useRef(0);
  const targetRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const movedDistRef = useRef(0);
  const lastCommittedIdxRef = useRef(initialIdx);
  const wheelLockRef = useRef<number | null>(null);

  const clampIdx = useCallback(
    (idx: number) => Math.max(0, Math.min(Math.max(0, options.length - 1), idx)),
    [options.length]
  );

  const commitIdx = useCallback(
    (rawIdx: number) => {
      const idx = clampIdx(rawIdx);
      if (idx !== lastCommittedIdxRef.current) {
        lastCommittedIdxRef.current = idx;
        const next = options[idx];
        if (next && next.id !== value) {
          onChange(next.id);
        }
      }
    },
    [clampIdx, onChange, options, value]
  );

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startPhysicsLoop = useCallback(() => {
    if (rafRef.current !== null) return;
    let prev = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(48, Math.max(8, now - prev));
      prev = now;
      const frameScale = dt / 16.67;

      if (draggingRef.current) {
        rafRef.current = null;
        return;
      }

      if (targetRef.current !== null) {
        const diff = targetRef.current - posRef.current;
        if (Math.abs(diff) < 0.004) {
          posRef.current = targetRef.current;
          velRef.current = 0;
          setPos(posRef.current);
          commitIdx(targetRef.current);
          targetRef.current = null;
          rafRef.current = null;
          return;
        }
        posRef.current += diff * Math.min(1, 0.22 * frameScale);
        setPos(posRef.current);
        commitIdx(Math.round(posRef.current));
      } else {
        // Inertia decay before snapping to nearest slot
        velRef.current *= Math.pow(0.88, frameScale);
        posRef.current += velRef.current * frameScale;

        const maxIdx = Math.max(0, options.length - 1);
        if (posRef.current < 0 || posRef.current > maxIdx) {
          velRef.current *= 0.55;
        }
        setPos(posRef.current);
        commitIdx(Math.round(posRef.current));

        if (Math.abs(velRef.current) < 0.035) {
          targetRef.current = clampIdx(Math.round(posRef.current));
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [clampIdx, commitIdx, options.length]);

  // Sync smoothly when value changes externally (e.g., reset button)
  useEffect(() => {
    const idx = Math.max(0, options.findIndex((o) => o.id === value));
    lastCommittedIdxRef.current = idx;
    if (!draggingRef.current && Math.abs(posRef.current - idx) > 0.02) {
      targetRef.current = idx;
      velRef.current = 0;
      startPhysicsLoop();
    }
  }, [value, options, startPhysicsLoop]);

  useEffect(() => {
    return () => {
      stopAnim();
      if (wheelLockRef.current !== null) window.clearTimeout(wheelLockRef.current);
    };
  }, [stopAnim]);

  const spinTo = (idx: number) => {
    const nextIdx = clampIdx(idx);
    stopAnim();
    velRef.current = 0;
    targetRef.current = nextIdx;
    startPhysicsLoop();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    stopAnim();
    targetRef.current = null;
    velRef.current = 0;
    draggingRef.current = true;
    lastYRef.current = e.clientY;
    lastTimeRef.current = performance.now();
    movedDistRef.current = 0;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    const now = performance.now();
    const dy = e.clientY - lastYRef.current;
    const dt = Math.max(8, now - lastTimeRef.current);
    movedDistRef.current += Math.abs(dy);

    const maxIdx = Math.max(0, options.length - 1);
    let deltaPos = -dy / SLOT_HEIGHT;
    if ((posRef.current < 0 && deltaPos < 0) || (posRef.current > maxIdx && deltaPos > 0)) {
      deltaPos *= 0.28; // Apple-like rubber-band resistance at drum limits
    }
    posRef.current += deltaPos;
    // Track velocity in slots per ~16.67ms frame
    velRef.current = deltaPos * (16.67 / dt);
    lastYRef.current = e.clientY;
    lastTimeRef.current = now;

    setPos(posRef.current);
    commitIdx(Math.round(posRef.current));
  };

  const finishDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const maxIdx = Math.max(0, options.length - 1);

    if (posRef.current < 0 || posRef.current > maxIdx) {
      targetRef.current = clampIdx(Math.round(posRef.current));
      velRef.current = 0;
    } else if (Math.abs(velRef.current) > 0.08) {
      targetRef.current = null;
      velRef.current = Math.max(-1.1, Math.min(1.1, velRef.current));
    } else {
      targetRef.current = clampIdx(Math.round(posRef.current));
      velRef.current = 0;
    }
    startPhysicsLoop();
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    if (wheelLockRef.current !== null) return;
    const step = Math.sign(e.deltaY);
    const base = targetRef.current !== null ? targetRef.current : Math.round(posRef.current);
    spinTo(base + step);
    wheelLockRef.current = window.setTimeout(() => {
      wheelLockRef.current = null;
    }, 65);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const cur = targetRef.current !== null ? targetRef.current : Math.round(posRef.current);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      spinTo(cur + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      spinTo(cur - 1);
    }
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col items-center">
      <div
        className="mb-1.5 font-medium tracking-wide"
        style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}
      >
        {label}
      </div>

      <div
        role="listbox"
        tabIndex={0}
        aria-label={label}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        className="relative w-full overflow-hidden select-none cursor-grab active:cursor-grabbing outline-none focus-visible:ring-2 rounded-xl"
        style={{
          height: `${STAGE_HEIGHT}px`,
          perspective: '780px',
          touchAction: 'none',
          maskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 18%, black 42%, black 58%, rgba(0,0,0,0.42) 82%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.42) 18%, black 42%, black 58%, rgba(0,0,0,0.42) 82%, transparent 100%)',
        }}
      >
        <div
          className="relative w-full h-full"
          style={{
            transformStyle: 'preserve-3d',
            transform: `translateZ(-${RADIUS}px)`,
          }}
        >
          {options.map((opt, idx) => {
            const offset = idx - pos;
            if (Math.abs(offset) > 3.8) return null;

            const angle = offset * ANGLE_STEP;
            const rad = (angle * Math.PI) / 180;
            const isCenter = Math.abs(offset) < 0.45;
            const opacity = Math.max(0.15, Math.pow(Math.max(0, Math.cos(rad)), 1.7));

            return (
              <button
                key={opt.id}
                type="button"
                role="option"
                aria-selected={opt.id === value}
                onClick={() => {
                  if (movedDistRef.current < 6) spinTo(idx);
                }}
                className="no-press-scale absolute left-0 right-0 flex items-center justify-center px-3 bg-transparent border-0 cursor-pointer truncate"
                style={{
                  top: '50%',
                  height: `${SLOT_HEIGHT}px`,
                  marginTop: `-${SLOT_HEIGHT / 2}px`,
                  fontSize: isCenter ? '17px' : '16px',
                  fontWeight: isCenter ? 600 : 400,
                  color: isCenter ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  opacity,
                  transform: `rotateX(${(-angle).toFixed(2)}deg) translateZ(${RADIUS}px)`,
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  willChange: 'transform, opacity',
                }}
              >
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface WheelPickerSheetProps {
  open: boolean;
  onClose: () => void;
  sourceFilter: ShelfFilter;
  tagFilter: string;
  tagOptions: string[];
  matchCount: number;
  onChangeSource: (next: ShelfFilter) => void;
  onChangeTag: (next: string) => void;
  onReset: () => void;
}

const SOURCE_OPTIONS: WheelOption[] = [
  { id: 'all', label: '全部来源' },
  { id: 'recent', label: '最近在背' },
  { id: 'local', label: '本地文档' },
  { id: 'mubu', label: '幕布' },
  { id: 'obsidian', label: 'Obsidian' },
];

export const WheelPickerSheet: React.FC<WheelPickerSheetProps> = ({
  open,
  onClose,
  sourceFilter,
  tagFilter,
  tagOptions,
  matchCount,
  onChangeSource,
  onChangeTag,
  onReset,
}) => {
  const rightOptions: WheelOption[] = [
    { id: 'all', label: '全部标签' },
    ...tagOptions.map((t) => ({ id: t, label: t })),
  ];
  const isFiltered = sourceFilter !== 'all' || tagFilter !== 'all';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="书架筛选"
      maxWidth="460px"
      headerRight={
        <div className="flex items-center gap-2">
          {isFiltered && (
            <button
              type="button"
              onClick={onReset}
              className="px-3 h-8 rounded-full border-0 cursor-pointer font-medium"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--ink-secondary)',
                fontSize: '13px',
              }}
            >
              重置
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 h-8 rounded-full border-0 cursor-pointer font-medium"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-ink)',
              fontSize: '13px',
            }}
          >
            完成
          </button>
        </div>
      }
    >
      <div className="relative py-2">
        {/* Cylindrical neutral center selection lens (iOS UIPickerView style) */}
        <div
          aria-hidden="true"
          className="absolute inset-x-1 pointer-events-none"
          style={{
            top: `${8 + 26 + (STAGE_HEIGHT - SLOT_HEIGHT) / 2}px`,
            height: `${SLOT_HEIGHT}px`,
            borderRadius: '11px',
            background: 'var(--bg-subtle)',
            border: '0.5px solid var(--hairline)',
          }}
        />

        {/* Dual true-3D cylindrical drum columns */}
        <div className="relative z-10 flex items-start gap-1">
          <DrumWheelColumn
            label="来源与状态"
            options={SOURCE_OPTIONS}
            value={sourceFilter}
            onChange={(id) => onChangeSource(id as ShelfFilter)}
          />
          <DrumWheelColumn
            label="学科与标签"
            options={rightOptions}
            value={tagFilter}
            onChange={onChangeTag}
          />
        </div>

        {/* Subtle barrel curvature top/bottom vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-9 h-10"
          style={{
            background: 'linear-gradient(to bottom, var(--bg-glass-strong), transparent)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-2 h-10"
          style={{
            background: 'linear-gradient(to top, var(--bg-glass-strong), transparent)',
          }}
        />
      </div>

      <div
        className="mt-1 pb-1 text-center tabular-nums"
        style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
      >
        当前匹配 {matchCount} 册书目，上下拨动滚筒实时筛选
      </div>
    </BottomSheet>
  );
};
