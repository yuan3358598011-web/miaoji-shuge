import React, { useMemo, useState } from 'react';
import {
  MagnifyingGlass,
  X,
  BookOpen,
  FileText,
  TreeStructure,
  SidebarSimple,
} from '@phosphor-icons/react';
import type { Book, Chapter } from '../../core/domain/types';
import { searchKnowledgeBase } from '../../core/connectors/wikilinks';
import { SegmentedControl } from '../ui/SegmentedControl';

interface KnowledgeSidebarProps {
  open: boolean;
  books: Book[];
  allChapters: Chapter[];
  activeBookId: string;
  activeChapterId?: string;
  onClose: () => void;
  onSelectChapter: (chapterId: string, nodeId?: string) => void;
  onJumpToBook?: (bookId: string, chapterId?: string, nodeId?: string) => void;
}

/**
 * Mubu-inspired collapsible left knowledge sidebar at the SAME layout level as the reader.
 * Smoothly pushes the reader column aside instead of floating above it with a backdrop.
 */
export const KnowledgeSidebar: React.FC<KnowledgeSidebarProps> = ({
  open,
  books,
  allChapters,
  activeBookId,
  activeChapterId,
  onClose,
  onSelectChapter,
  onJumpToBook,
}) => {
  const [tab, setTab] = useState<'all' | 'current'>('all');
  const [query, setQuery] = useState('');

  const currentBookChapters = useMemo(
    () =>
      allChapters
        .filter((c) => c.bookId === activeBookId)
        .sort((a, b) => a.order - b.order),
    [allChapters, activeBookId]
  );

  const searchResults = useMemo(() => {
    if (!query.trim()) return [];
    return searchKnowledgeBase(query, books, allChapters, 40);
  }, [query, books, allChapters]);

  const handleJump = (bookId: string, chapterId: string, nodeId?: string) => {
    if (bookId === activeBookId) {
      onSelectChapter(chapterId, nodeId);
    } else if (onJumpToBook) {
      onJumpToBook(bookId, chapterId, nodeId);
    }
    // Keep sidebar open on wide tablets/desktops so users can browse multiple notes smoothly;
    // collapse automatically only on narrow phone viewports.
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      onClose();
    }
  };

  return (
    <>
      <div
        aria-hidden="true"
        data-open={open ? 'true' : 'false'}
        onClick={onClose}
        className="kb-sidebar-backdrop md:hidden fixed inset-0 z-30 bg-black/35"
      />
      <aside
        aria-label="知识库侧边栏"
        aria-hidden={!open}
        data-open={open ? 'true' : 'false'}
        className="kb-sidebar-panel shrink-0 h-full overflow-hidden flex flex-col"
        style={{
          background: 'var(--bg-canvas)',
          fontFamily: 'var(--font-sans)',
        }}
      >
        <div className="w-[280px] max-w-[82vw] h-full flex flex-col pt-safe pb-safe">
          {/* Top row */}
          <div className="flex items-center justify-between px-4 pb-3 shrink-0">
            <div className="flex items-center gap-2" style={{ color: 'var(--ink-primary)' }}>
              <SidebarSimple size={18} />
              <span className="font-semibold" style={{ fontSize: '15px' }}>
                知识库
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="收起侧边栏"
              className="w-8 h-8 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <X size={17} />
            </button>
          </div>

          {/* Instant global knowledge search (type="text" avoids browser's extra blue clear X) */}
          <div className="px-4 pb-3 shrink-0">
            <div
              className="flex items-center gap-2 px-3 h-9 rounded-full"
              style={{ background: 'var(--bg-subtle)' }}
            >
              <MagnifyingGlass size={15} style={{ color: 'var(--ink-tertiary)' }} className="shrink-0" />
              <input
                type="text"
                inputMode="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索文档或知识点…"
                className="flex-1 min-w-0 bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '13px', color: 'var(--ink-primary)' }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="清除搜索词"
                  className="bg-transparent border-0 p-0 cursor-pointer flex items-center shrink-0"
                  style={{ color: 'var(--ink-tertiary)' }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

        {/* Tabs (when not searching) */}
        {!query.trim() && (
          <div className="px-4 pb-3 shrink-0">
            <SegmentedControl
              ariaLabel="侧边栏视图"
              value={tab}
              onChange={setTab}
              options={[
                { id: 'all', label: `全部 (${books.length})` },
                { id: 'current', label: `当前目录 (${currentBookChapters.length})` },
              ]}
            />
          </div>
        )}

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {query.trim() ? (
            searchResults.length === 0 ? (
              <div className="py-12 px-4 text-center flex flex-col items-center gap-3" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                <span>未找到匹配「{query.trim()}」的章节或知识点</span>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="px-3 h-8 rounded-full border-0 cursor-pointer"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '13px' }}
                >
                  清空搜索
                </button>
              </div>
            ) : (
              <div className="space-y-0.5">
                {searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => handleJump(res.bookId, res.chapterId, res.nodeId)}
                    className="w-full text-left px-2.5 py-2.5 rounded-xl border-0 bg-transparent cursor-pointer hover:bg-black/5 flex items-start gap-2"
                    style={{ borderBottom: '0.5px solid var(--hairline)' }}
                  >
                    <span className="mt-0.5 shrink-0" style={{ color: 'var(--ink-tertiary)' }}>
                      {res.matchType === 'book' ? (
                        <BookOpen size={15} />
                      ) : res.matchType === 'heading' ? (
                        <TreeStructure size={15} style={{ color: 'var(--fmt-link)' }} />
                      ) : (
                        <FileText size={15} />
                      )}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span
                        className="block truncate font-medium"
                        style={{ fontSize: '14px', color: 'var(--ink-primary)' }}
                      >
                        {res.title}
                      </span>
                      <span
                        className="block truncate mt-0.5"
                        style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}
                      >
                        {res.snippet}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : tab === 'all' ? (
            <div className="space-y-1">
              {books.map((b) => {
                const isActive = b.id === activeBookId;
                const firstCh = allChapters
                  .filter((c) => c.bookId === b.id)
                  .sort((a, b2) => a.order - b2.order)[0];
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => firstCh && handleJump(b.id, firstCh.id)}
                    className="w-full text-left px-3 py-2.5 rounded-xl border-0 cursor-pointer flex items-center gap-2.5"
                    style={{
                      background: isActive ? 'var(--accent-soft)' : 'transparent',
                      color: isActive ? 'var(--accent)' : 'var(--ink-primary)',
                    }}
                  >
                    <BookOpen size={17} className="shrink-0" />
                    <span className="flex-1 min-w-0">
                      <span className="block truncate font-medium" style={{ fontSize: '14px' }}>
                        {b.title}
                      </span>
                      <span
                        className="block truncate"
                        style={{ fontSize: '13px', color: isActive ? 'var(--accent)' : 'var(--ink-tertiary)' }}
                      >
                        {b.chapterCount} 章
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-0.5">
              {currentBookChapters.map((ch) => {
                const isActive = ch.id === activeChapterId;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => handleJump(activeBookId, ch.id)}
                    className="w-full text-left px-3 py-2.5 rounded-xl border-0 cursor-pointer truncate"
                    style={{
                      fontSize: '14px',
                      fontWeight: isActive ? 600 : 400,
                      background: isActive ? 'var(--accent-soft)' : 'transparent',
                      color: isActive ? 'var(--accent)' : 'var(--ink-primary)',
                    }}
                  >
                    {ch.title}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
    </>
  );
};
