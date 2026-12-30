import React, { useMemo, useState } from 'react';
import {
  MagnifyingGlass,
  SquaresFour,
  ListBullets,
  DotsThree,
  BookOpenText,
  Trash,
  FilePlus,
  Image as ImageIcon,
  DownloadSimple,
  CaretUpDown,
  NotePencil,
  X,
  Plus,
} from '@phosphor-icons/react';
import type { Book } from '../../core/domain/types';
import { mergeBookTags, parseTagInput } from '../../core/connectors/tags';
import { BookCover } from './BookCover';
import { BottomSheet } from '../ui/BottomSheet';
import { WheelPickerSheet, type ShelfFilter } from './WheelPickerSheet';

interface BookshelfPageProps {
  books: Book[];
  coverUrls: Record<string, string>;
  onOpenBook: (book: Book) => void;
  onOpenImport: (targetBookId?: string) => void;
  onOpenCreateNote?: () => void;
  onDeleteBook: (bookId: string) => void;
  onUpdateCoverVariant: (bookId: string, variant: Book['coverVariant']) => void;
  onUploadCustomCover: (bookId: string, file: File) => void;
  onUpdateBookTags: (bookId: string, tags: string[]) => void;
  onExportObsidian: (book: Book) => void;
}

const SOURCE_LABELS: Record<ShelfFilter, string> = {
  all: '全部书目',
  recent: '最近在背',
  local: '本地文档',
  mubu: '幕布',
  obsidian: 'Obsidian',
};

const VARIANTS: Array<{ id: Book['coverVariant']; label: string; color: string }> = [
  { id: 'ivory', label: '素白', color: '#FAF9F5' },
  { id: 'linen', label: '亚麻', color: '#F4F1EA' },
  { id: 'stone', label: '暖灰', color: '#F0F1F2' },
  { id: 'mist', label: '雾青', color: '#EFF3F6' },
  { id: 'slate', label: '炭黑', color: '#252629' },
];

export const BookshelfPage: React.FC<BookshelfPageProps> = ({
  books,
  coverUrls,
  onOpenBook,
  onOpenImport,
  onOpenCreateNote,
  onDeleteBook,
  onUpdateCoverVariant,
  onUploadCustomCover,
  onUpdateBookTags,
  onExportObsidian,
}) => {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ShelfFilter>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [wheelOpen, setWheelOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [activeMenuBookId, setActiveMenuBookId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [confirmDeleteBook, setConfirmDeleteBook] = useState<Book | null>(null);

  const activeMenuBook = useMemo(
    () => (activeMenuBookId ? books.find((b) => b.id === activeMenuBookId) ?? null : null),
    [books, activeMenuBookId]
  );

  const tagOptions = useMemo(() => {
    const set = new Set<string>();
    books.forEach((b) => b.tags.forEach((t) => {
      const trimmed = t.trim();
      if (trimmed) set.add(trimmed);
    }));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [books]);

  React.useEffect(() => {
    if (tagFilter !== 'all' && !tagOptions.includes(tagFilter)) {
      setTagFilter('all');
    }
  }, [tagFilter, tagOptions]);

  const suggestedTags = useMemo(() => {
    if (!activeMenuBook) return [];
    const currentSet = new Set(activeMenuBook.tags);
    const others = new Set<string>();
    for (const b of books) {
      if (b.id === activeMenuBook.id) continue;
      for (const t of b.tags) {
        const trimmed = t.trim();
        if (trimmed && trimmed !== '标签' && !currentSet.has(trimmed)) {
          others.add(trimmed);
        }
      }
    }
    return Array.from(others).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [books, activeMenuBook]);

  const handleAddDraftTags = () => {
    if (!activeMenuBook) return;
    const incoming = parseTagInput(tagDraft);
    if (incoming.length === 0) return;
    onUpdateBookTags(activeMenuBook.id, mergeBookTags(activeMenuBook.tags, incoming));
    setTagDraft('');
  };

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = books.filter((b) => {
      if (filter === 'local' && b.origin !== 'local') return false;
      if (filter === 'mubu' && b.origin !== 'mubu') return false;
      if (filter === 'obsidian' && b.origin !== 'obsidian') return false;
      if (tagFilter !== 'all' && !b.tags.includes(tagFilter)) return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        (b.author ?? '').toLowerCase().includes(q) ||
        b.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
    if (filter === 'recent') {
      list = [...list].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    } else {
      list = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return list;
  }, [books, query, filter, tagFilter]);

  const activeFilterSummary = useMemo(() => {
    const srcLabel = SOURCE_LABELS[filter];
    if (tagFilter === 'all') return srcLabel;
    if (filter === 'all') return tagFilter;
    return `${srcLabel} / ${tagFilter}`;
  }, [filter, tagFilter]);

  const isFiltered = filter !== 'all' || tagFilter !== 'all';

  return (
    <div className="w-full max-w-[1040px] mx-auto px-5 pt-safe pb-32">
      {/* Google Maps-style floating pill search bar */}
      <div className="pt-2 pb-3 flex items-center gap-2.5">
        <div
          className="flex-1 flex items-center gap-2.5 h-11 px-4 rounded-full"
          style={{
            background: 'var(--bg-surface)',
            border: '0.5px solid var(--hairline)',
            boxShadow: '0 4px 16px -6px rgba(0,0,0,0.08)',
          }}
        >
          <MagnifyingGlass size={19} weight="regular" style={{ color: 'var(--ink-secondary)' }} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索书名、学科或标签"
            aria-label="搜索书架"
            className="flex-1 bg-transparent border-0 outline-none text-[15px]"
            style={{ color: 'var(--ink-primary)' }}
          />
        </div>

        {onOpenCreateNote && (
          <button
            type="button"
            onClick={onOpenCreateNote}
            aria-label="从 0 新建笔记"
            title="新建笔记"
            className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            style={{
              background: 'var(--bg-surface)',
              border: '0.5px solid var(--hairline)',
              color: 'var(--accent)',
              boxShadow: '0 4px 16px -6px rgba(0,0,0,0.08)',
            }}
          >
            <NotePencil size={20} weight="regular" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
          aria-label={viewMode === 'grid' ? '切换列表视图' : '切换书封视图'}
          className="w-11 h-11 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors"
          style={{
            background: 'var(--bg-surface)',
            border: '0.5px solid var(--hairline)',
            color: 'var(--ink-secondary)',
            boxShadow: '0 4px 16px -6px rgba(0,0,0,0.08)',
          }}
        >
          {viewMode === 'grid' ? <ListBullets size={20} /> : <SquaresFour size={20} />}
        </button>
      </div>

      {/* WeRead-style page title with compact drum picker trigger */}
      <div className="flex items-center justify-between gap-3 pt-2 mb-6">
        <div className="flex items-baseline gap-3 min-w-0">
          <h1 className="m-0 font-bold tracking-tight shrink-0" style={{ fontSize: '28px' }}>
            书架
          </h1>
          <span className="tabular-nums shrink-0" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
            共 {filteredBooks.length} 册
          </span>
        </div>

        <button
          type="button"
          onClick={() => setWheelOpen(true)}
          aria-label="打开滚筒筛选"
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full cursor-pointer transition-colors shrink-0 max-w-[58%]"
          style={{
            fontSize: '14px',
            fontWeight: isFiltered ? 600 : 400,
            background: isFiltered ? 'var(--accent-soft)' : 'var(--bg-surface)',
            color: isFiltered ? 'var(--accent)' : 'var(--ink-secondary)',
            border: isFiltered ? '0.5px solid var(--cloze-border)' : '0.5px solid var(--hairline)',
          }}
        >
          <span key={`${filter}-${tagFilter}`} className="animate-slot-roll truncate">
            {activeFilterSummary}
          </span>
          <CaretUpDown size={15} weight="regular" className="shrink-0" />
        </button>
      </div>

      {/* Empty state */}
      {filteredBooks.length === 0 ? (
        <div className="py-20 text-center flex flex-col items-center">
          <BookOpenText size={44} weight="light" style={{ color: 'var(--ink-tertiary)' }} />
          <p className="mt-4 mb-1 font-medium" style={{ fontSize: '16px', color: 'var(--ink-primary)' }}>
            {query ? '没有找到匹配的书目' : '书架还是空的'}
          </p>
          <p className="m-0 mb-6" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
            支持导入 Word、PDF、PPT、EPUB、Markdown、幕布大纲与网页
          </p>
          <button
            type="button"
            onClick={() => onOpenImport()}
            className="h-11 px-6 rounded-full border-0 cursor-pointer font-medium"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
          >
            导入第一份材料
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        /* WeRead spacious paper book grid */
        <div
          key={`grid-${filter}-${tagFilter}`}
          className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-x-3.5 sm:gap-x-5 gap-y-6 sm:gap-y-8"
        >
          {filteredBooks.map((book, idx) => (
            <div
              key={book.id}
              className="group flex flex-col min-w-0 animate-choreo-item"
              style={{ animationDelay: `${180 + Math.min(idx * 68, 480)}ms` }}
            >
              <button
                type="button"
                onClick={() => onOpenBook(book)}
                className="w-full p-0 bg-transparent border-0 text-left cursor-pointer transition-transform duration-300 active:scale-[0.97] hover:-translate-y-1 focus:outline-none"
              >
                <BookCover book={book} customCoverUrl={coverUrls[book.id]} />
              </button>
              <div className="mt-2.5 flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => onOpenBook(book)}
                  className="w-full p-0 bg-transparent border-0 text-left cursor-pointer"
                >
                  <div
                    className="font-medium line-clamp-2 break-words leading-snug"
                    style={{ fontSize: '14px', color: 'var(--ink-primary)' }}
                  >
                    {book.title}
                  </div>
                </button>
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => onOpenBook(book)}
                    className="flex-1 min-w-0 p-0 bg-transparent border-0 text-left cursor-pointer"
                  >
                    <div
                      className="tabular-nums truncate"
                      style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                    >
                      {book.highlightCount} 重点
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`${book.title} 更多操作`}
                    onClick={() => {
                      setTagDraft('');
                      setActiveMenuBookId(book.id);
                    }}
                    className="w-7 h-7 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer shrink-0 -mr-1"
                    style={{ color: 'var(--ink-tertiary)' }}
                  >
                    <DotsThree size={20} weight="bold" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Inset-grouped compact list view */
        <div
          key={`list-${filter}-${tagFilter}`}
          className="rounded-[14px] overflow-hidden animate-choreo-item"
          style={{
            background: 'var(--bg-surface)',
            border: '0.5px solid var(--hairline)',
            boxShadow: 'var(--card-shadow)',
            animationDelay: '160ms',
          }}
        >
          {filteredBooks.map((book, idx) => (
            <div
              key={book.id}
              className="flex items-center justify-between gap-3 px-5 py-4 animate-choreo-item"
              style={{
                borderTop: idx === 0 ? 'none' : '0.5px solid var(--hairline)',
                animationDelay: `${210 + Math.min(idx * 68, 480)}ms`,
              }}
            >
              <button
                type="button"
                onClick={() => onOpenBook(book)}
                className="flex-1 min-w-0 p-0 bg-transparent border-0 text-left cursor-pointer"
              >
                <div className="font-medium truncate" style={{ fontSize: '16px', color: 'var(--ink-primary)' }}>
                  {book.title}
                </div>
                <div className="mt-1 tabular-nums" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  {book.highlightCount > 0 ? `已掌握 ${book.progressPct}%（共 ${book.highlightCount} 处重点）` : '尚未划重点'}
                </div>
              </button>
              <button
                type="button"
                aria-label={`${book.title} 更多操作`}
                onClick={() => {
                  setTagDraft('');
                  setActiveMenuBookId(book.id);
                }}
                className="w-9 h-9 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer shrink-0"
                style={{ color: 'var(--ink-secondary)' }}
              >
                <DotsThree size={22} weight="bold" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Book actions Bottom Sheet */}
      <BottomSheet
        open={Boolean(activeMenuBook)}
        onClose={() => {
          setActiveMenuBookId(null);
          setTagDraft('');
        }}
        title={activeMenuBook?.title ?? '书目操作'}
      >
        {activeMenuBook && (
          <div className="space-y-5">
            <div>
              <div className="mb-2.5" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                切换纸质封面色调
              </div>
              <div className="flex items-center gap-3">
                {VARIANTS.map((v) => {
                  const selected = activeMenuBook.coverVariant === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onUpdateCoverVariant(activeMenuBook.id, v.id)}
                      className="flex flex-col items-center gap-1.5 bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <span
                        className="w-10 h-10 rounded-full block"
                        style={{
                          background: v.color,
                          border: selected ? '2px solid var(--accent)' : '0.5px solid var(--hairline)',
                        }}
                      />
                      <span style={{ fontSize: '13px', color: selected ? 'var(--accent)' : 'var(--ink-secondary)' }}>
                        {v.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-2.5" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                书目标签
              </div>

              {activeMenuBook.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2.5">
                  {activeMenuBook.tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        onUpdateBookTags(
                          activeMenuBook.id,
                          activeMenuBook.tags.filter((t) => t !== tag)
                        )
                      }
                      aria-label={`移除标签 ${tag}`}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border-0 cursor-pointer"
                      style={{
                        fontSize: '13px',
                        background: 'var(--accent-soft)',
                        color: 'var(--accent)',
                      }}
                    >
                      <span>#{tag}</span>
                      <X size={12} weight="bold" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddDraftTags();
                    }
                  }}
                  placeholder="输入新标签，回车添加"
                  aria-label="输入新标签"
                  className="flex-1 h-10 px-3.5 rounded-xl outline-none min-w-0"
                  style={{
                    fontSize: '14px',
                    background: 'var(--bg-subtle)',
                    border: '0.5px solid var(--hairline)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <button
                  type="button"
                  disabled={parseTagInput(tagDraft).length === 0}
                  onClick={handleAddDraftTags}
                  className="h-10 px-4 rounded-xl border-0 cursor-pointer font-medium shrink-0 disabled:opacity-40"
                  style={{
                    fontSize: '14px',
                    background: 'var(--accent)',
                    color: 'var(--accent-ink)',
                  }}
                >
                  添加
                </button>
              </div>

              {suggestedTags.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="mr-0.5" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                    书架已有：
                  </span>
                  {suggestedTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        onUpdateBookTags(activeMenuBook.id, mergeBookTags(activeMenuBook.tags, [tag]))
                      }
                      aria-label={`添加标签 ${tag}`}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full border-0 cursor-pointer"
                      style={{
                        fontSize: '13px',
                        background: 'var(--bg-subtle)',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      <Plus size={12} weight="bold" aria-hidden="true" />
                      <span>{tag}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-subtle)' }}>
              <button
                type="button"
                onClick={() => {
                  const id = activeMenuBook.id;
                  setActiveMenuBookId(null);
                  setTagDraft('');
                  onOpenImport(id);
                }}
                className="w-full flex items-center gap-3 px-4 py-3.5 bg-transparent border-0 text-left cursor-pointer"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              >
                <FilePlus size={20} style={{ color: 'var(--accent)' }} />
                <span>向这本书追加新材料章节</span>
              </button>

              <label
                className="w-full flex items-center gap-3 px-4 py-3.5 cursor-pointer"
                style={{ borderTop: '0.5px solid var(--hairline)', fontSize: '15px', color: 'var(--ink-primary)' }}
              >
                <ImageIcon size={20} style={{ color: 'var(--ink-secondary)' }} />
                <span>上传自定义封面图片</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      onUploadCustomCover(activeMenuBook.id, f);
                      setActiveMenuBookId(null);
                      setTagDraft('');
                    }
                  }}
                />
              </label>

              <button
                type="button"
                onClick={() => {
                  onExportObsidian(activeMenuBook);
                  setActiveMenuBookId(null);
                  setTagDraft('');
                }}
                className="w-full flex items-center gap-3 px-4 py-3.5 bg-transparent border-0 text-left cursor-pointer"
                style={{ borderTop: '0.5px solid var(--hairline)', fontSize: '15px', color: 'var(--ink-primary)' }}
              >
                <DownloadSimple size={20} style={{ color: 'var(--ink-secondary)' }} />
                <span className="whitespace-nowrap">导出为 Obsidian Markdown</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = activeMenuBook;
                  setActiveMenuBookId(null);
                  setTagDraft('');
                  setConfirmDeleteBook(target);
                }}
                className="w-full flex items-center gap-3 px-4 py-3.5 bg-transparent border-0 text-left cursor-pointer"
                style={{ borderTop: '0.5px solid var(--hairline)', fontSize: '15px', color: 'var(--danger)' }}
              >
                <Trash size={20} />
                <span>从书架移除</span>
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <BottomSheet
        open={Boolean(confirmDeleteBook)}
        onClose={() => setConfirmDeleteBook(null)}
        title="移除书目确认"
        detent="half"
      >
        {confirmDeleteBook && (
          <div className="space-y-5">
            <p className="m-0 leading-relaxed" style={{ fontSize: '15px', color: 'var(--ink-primary)' }}>
              确定将「<strong>{confirmDeleteBook.title}</strong>」从书架永久移除吗？
            </p>
            <p className="m-0" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              将同时清空该书的 {confirmDeleteBook.chapterCount} 个章节、{confirmDeleteBook.highlightCount} 处重点及关联闪卡，移除后无法恢复。
            </p>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteBook(null)}
                className="flex-1 h-11 rounded-full border-0 cursor-pointer font-medium"
                style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '15px' }}
              >
                保留书目
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteBook(confirmDeleteBook.id);
                  setConfirmDeleteBook(null);
                }}
                className="flex-1 h-11 rounded-full border-0 cursor-pointer font-medium"
                style={{ background: 'var(--danger)', color: '#FFFFFF', fontSize: '15px' }}
              >
                确认移除
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <WheelPickerSheet
        open={wheelOpen}
        onClose={() => setWheelOpen(false)}
        sourceFilter={filter}
        tagFilter={tagFilter}
        tagOptions={tagOptions}
        matchCount={filteredBooks.length}
        onChangeSource={setFilter}
        onChangeTag={setTagFilter}
        onReset={() => {
          setFilter('all');
          setTagFilter('all');
        }}
      />
    </div>
  );
};
