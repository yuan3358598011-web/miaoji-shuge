import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  detent?: 'half' | 'full';
  maxWidth?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

const EXIT_MS = 220;

/**
 * Apple Maps / Google Maps multi-detent frosted bottom sheet.
 * Rendered via Portal to document.body so parent transforms can never clip fixed positioning.
 * Supports smooth enter & exit animations plus detent height spring transitions.
 */
export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  detent = 'half',
  maxWidth = '720px',
  headerRight,
  children,
}) => {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const [expanded, setExpanded] = useState(detent === 'full');

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      setExpanded(detent === 'full');
    } else if (mounted) {
      setClosing(true);
      const t = window.setTimeout(() => {
        setMounted(false);
        setClosing(false);
      }, EXIT_MS);
      return () => window.clearTimeout(t);
    }
  }, [open, detent, mounted]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  const sheetNode = (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Animated dim backdrop */}
      <button
        type="button"
        aria-hidden="true"
        tabIndex={-1}
        aria-label="关闭抽屉"
        onClick={onClose}
        className={`no-press-scale absolute inset-0 bg-black/32 backdrop-blur-[3px] border-0 cursor-pointer ${
          closing ? 'animate-backdrop-out' : 'animate-backdrop-in'
        }`}
      />

      <div
        className={`liquid-glass-strong relative w-full mx-auto rounded-t-[20px] flex flex-col overflow-hidden ${
          closing ? 'animate-sheet-sink' : 'animate-sheet-rise'
        }`}
        style={{
          maxWidth,
          maxHeight: expanded ? '92vh' : '74vh',
          color: 'var(--ink-primary)',
          transition: 'max-height 300ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {/* Top grabber pill (click toggles detent height) */}
        <button
          type="button"
          aria-label={expanded ? '收起至半屏' : '展开至全屏'}
          onClick={() => setExpanded((v) => !v)}
          className="no-press-scale w-full pt-2.5 pb-1.5 flex items-center justify-center bg-transparent border-0 cursor-pointer"
        >
          <span
            className="block rounded-full transition-transform duration-150 hover:scale-x-110"
            style={{ width: '36px', height: '4px', background: 'var(--hairline)' }}
          />
        </button>

        {/* Sheet header */}
        <div
          className="flex items-center justify-between gap-3 px-5 pb-3"
          style={{ borderBottom: '0.5px solid var(--hairline)' }}
        >
          <h2 className="m-0 font-semibold tracking-tight truncate" style={{ fontSize: '18px' }}>
            {title}
          </h2>
          <div className="flex items-center gap-2 shrink-0">
            {headerRight}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="w-8 h-8 rounded-full flex items-center justify-center border-0 cursor-pointer transition-colors"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
            >
              <X size={17} weight="regular" />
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

  if (typeof document !== 'undefined') {
    return createPortal(sheetNode, document.body);
  }
  return sheetNode;
};
