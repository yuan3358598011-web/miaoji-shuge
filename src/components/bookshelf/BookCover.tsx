import React from 'react';
import type { Book } from '../../core/domain/types';

interface BookCoverProps {
  book: Book;
  customCoverUrl?: string | null;
  size?: 'grid' | 'list';
}

const PAPER_TONES: Record<Book['coverVariant'], { bg: string; ink: string; border: string }> = {
  ivory: { bg: '#FAF9F5', ink: '#1D1D1F', border: 'rgba(29,29,31,0.08)' },
  linen: { bg: '#F4F1EA', ink: '#26231E', border: 'rgba(38,35,30,0.09)' },
  stone: { bg: '#F0F1F2', ink: '#1C1E21', border: 'rgba(28,30,33,0.08)' },
  mist: { bg: '#EFF3F6', ink: '#1A2430', border: 'rgba(26,36,48,0.08)' },
  slate: { bg: '#252629', ink: '#F2F2F0', border: 'rgba(255,255,255,0.1)' },
};

/**
 * WeRead-inspired minimalist paper book cover.
 * ZERO loud colored header bars — pure typographic poise, left spine groove, and subtle drop shadow.
 */
export const BookCover: React.FC<BookCoverProps> = ({ book, customCoverUrl, size = 'grid' }) => {
  const tone = PAPER_TONES[book.coverVariant] ?? PAPER_TONES.ivory;
  const isCompact = size === 'list';

  return (
    <div
      className={`relative overflow-hidden rounded-[6px] select-none ${
        isCompact ? 'w-12 h-[66px] shrink-0' : 'w-full aspect-[3/4.15]'
      }`}
      style={{
        background: customCoverUrl ? 'var(--cover-fallback-bg)' : tone.bg,
        border: `0.5px solid ${tone.border}`,
        boxShadow: 'var(--book-shadow)',
      }}
    >
      {customCoverUrl ? (
        <img
          src={customCoverUrl}
          alt={book.title}
          className="w-full h-full object-cover"
        />
      ) : isCompact ? (
        <div className="w-full h-full flex items-center justify-center pl-1.5">
          <span
            className="font-serif-editorial font-semibold tracking-tight"
            style={{ color: tone.ink, fontSize: '15px', opacity: 0.86 }}
          >
            {book.title.trim().slice(0, 2)}
          </span>
        </div>
      ) : (
        <div className="w-full h-full flex flex-col justify-between p-2.5 sm:p-3.5 relative">
          {/* Subtle title placement matching classic Chinese editorial typography */}
          <div className="pl-1 sm:pl-1.5 pt-1.5 sm:pt-2.5">
            <div
              className="font-serif-editorial font-semibold leading-snug line-clamp-3 break-words text-[13px] sm:text-[14px]"
              style={{
                color: tone.ink,
                letterSpacing: '0.01em',
              }}
            >
              {book.title}
            </div>
            {book.author && (
              <div
                className="hidden sm:block mt-2 truncate"
                style={{ color: tone.ink, opacity: 0.45, fontSize: '13px' }}
              >
                {book.author}
              </div>
            )}
          </div>

          <div
            className="pl-1 sm:pl-1.5 flex items-center justify-between gap-1 whitespace-nowrap"
            style={{ color: tone.ink, opacity: 0.36, fontSize: '13px' }}
          >
            <span>{book.primaryFormat.toUpperCase()}</span>
            <span className="tabular-nums">{book.progressPct}%</span>
          </div>
        </div>
      )}

      {/* Left book spine crease */}
      <div className="book-spine-groove absolute inset-y-0 left-0 w-4 pointer-events-none" />
    </div>
  );
};
