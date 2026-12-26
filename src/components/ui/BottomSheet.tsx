import React, { useEffect, useState } from 'react';
import { X } from '@phosphor-icons/react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  detent?: 'half' | 'full';
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Apple Maps / Google Maps multi-detent frosted bottom sheet.
 * Replaces all lazy center modal dialogs per DESIGN.md.
 */
export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  detent = 'half',
  headerRight,
  children,
}) => {
  const [expanded, setExpanded] = useState(detent === 'full');

  useEffect(() => {
    setExpanded(detent === 'full');
  }, [detent, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Dim backdrop */}
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        aria-label="关闭抽屉"
        onClick={onClose}
        className="absolute inset-0 bg-black/30 backdrop-blur-[2px] border-0 cursor-pointer"
      />

      <div
        className="liquid-glass-strong animate-sheet-rise relative w-full mx-auto rounded-t-[26px] flex flex-col overflow-hidden transition-all duration-300"
        style={{
          maxWidth: '720px',
          maxHeight: expanded ? '92vh' : '74vh',
          color: 'var(--ink-primary)',
        }}
      >
        {/* Top grabber pill (click toggles detent height) */}
        <button
          type="button"
          aria-label={expanded ? '收起至半屏' : '展开至全屏'}
          onClick={() => setExpanded((v) => !v)}
          className="w-full pt-2.5 pb-1.5 flex items-center justify-center bg-transparent border-0 cursor-pointer"
        >
          <span
            className="block rounded-full"
            style={{ width: '38px', height: '5px', background: 'var(--hairline)' }}
          />
        </button>

        {/* Sheet header */}
        <div
          className="flex items-center justify-between gap-3 px-5 pb-3"
          style={{ borderBottom: '0.5px solid var(--hairline)' }}
        >
          <h2 className="m-0 font-semibold tracking-tight truncate" style={{ fontSize: '20px' }}>
            {title}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="w-9 h-9 rounded-full flex items-center justify-center border-0 cursor-pointer transition-colors"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
            >
              <X size={18} weight="regular" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-safe">
          {children}
        </div>
      </div>
    </div>
  );
};
