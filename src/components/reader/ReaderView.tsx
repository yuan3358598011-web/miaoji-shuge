import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import katex from 'katex';
import {
  CaretLeft,
  CaretUp,
  CaretDown,
  List,
  SlidersHorizontal,
  Eye,
  EyeSlash,
  TextAa,
  HighlighterCircle,
  FilePdf,
  Cards,
  Check,
  WarningCircle,
  PencilSimple,
  TreeStructure,
  Plus,
  Trash,
  Lock,
  LockOpen,
  StopCircle,
  SidebarSimple,
  MagnifyingGlass,
  BookOpen,
  FileText,
  LinkBreak,
  Hash,
  X,
} from '@phosphor-icons/react';
import type {
  AiProviderConfig,
  AppSettings,
  Book,
  Chapter,
  Flashcard,
  Highlight,
  HighlightDensity,
  OutlineNode,
  RichBlock,
  SkillPackage,
} from '../../core/domain/types';
import { OutlineTreeBlock } from './OutlineTreeBlock';
import { RichEditable, type RichEditorHandle } from './RichEditable';
import { MindMapView } from './MindMapView';
import {
  DEFAULT_ACTIVE_FORMATS,
  FormattingToolbar,
  setToolbarOverlayOpen,
  type ActiveFormatState,
  type InlineFormatAction,
} from './FormattingToolbar';
import { KnowledgeSidebar } from './KnowledgeSidebar';
import {
  buildKnowledgeLinkIndex,
  getAutoLinkTerms,
  resolveWikiLink,
} from '../../core/connectors/wikilinks';
import { inlineTokensToHtml, renderRichInlineTokens } from './RichTextInline';
import {
  countOutlineNodesRecursive,
  createOutlineNodeId,
  extractEditableOutlineFromMarkdown,
  findOutlineNode,
  insertBlockAtCursor,
  insertBulletIntoNoteMarkdown,
  insertTableIntoBlocks,
  insertTableIntoNoteMarkdown,
  parseStructuredNoteToSegments,
  serializeOutlineToMarkdown,
  splitMarkdownNoteWithTables,
} from '../../core/connectors/outlineTree';
import { readBinaryBlob } from '../../core/storage/db';
import { AntiIdleStudyTimer } from '../../core/analytics/studyTelemetry';
import {
  estimateBatchCost,
  stripSentenceIdsFromNote,
  type ChapterRunProgress,
} from '../../core/ai/aiPipeline';
import {
  buildMultiClozeCard,
  extractInlineHighlightSpans,
  extractSentenceAroundSelection,
} from '../../core/memory/clozeBuilder';
import { BottomSheet } from '../ui/BottomSheet';
import { SegmentedControl } from '../ui/SegmentedControl';
import type { GlobalProgressTask } from '../ui/FloatingProgressRing';
import { PdfPageSheet } from './PdfPageSheet';
import { FlashcardEditorSheet } from '../study/FlashcardEditorSheet';

interface ReaderViewProps {
  book: Book;
  chapters: Chapter[];
  highlights: Highlight[];
  settings: AppSettings;
  skills: SkillPackage[];
  activeProvider?: AiProviderConfig;
  initialChapterId?: string;
  initialReciteMode?: boolean;
  initialEditMode?: boolean;
  onBack: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddManualHighlight: (chapterId: string, blockId: string, text: string, startOffset: number, endOffset: number) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onClearHighlightsBySource?: (chapterId: string, source: Highlight['source']) => Promise<void> | void;
  onCreateFlashcardFromText: (
    chapterId: string,
    front: string,
    back: string,
    sourceExcerpt?: string
  ) => Promise<Flashcard | null> | void;
  onUpdateFlashcard?: (
    cardId: string,
    patch: { front: string; back: string; sourceExcerpt?: string }
  ) => Promise<void> | void;
  onDeleteFlashcard?: (cardId: string) => Promise<void> | void;
  onRunRuleHighlight: (chapter: Chapter, density: HighlightDensity) => Promise<{ addedCount: number } | void>;
  onRunAiOrganize: (
    chapters: Chapter[],
    skill: SkillPackage,
    onProgress: (states: ChapterRunProgress[]) => void,
    signal?: AbortSignal
  ) => Promise<{ haltedByFuse: boolean; totalTokensUsed: number; totalCachedTokens: number }>;
  onOpenAiSetup?: () => void;
  onUpdateChapter?: (chapter: Chapter) => Promise<void> | void;
  onCreateChapter?: (bookId: string, title?: string) => Promise<string>;
  onDeleteChapter?: (chapterId: string) => Promise<void> | void;
  onMoveChapter?: (chapterId: string, dir: 'up' | 'down') => Promise<void> | void;
  onSplitChaptersByDepth2?: (bookId: string) => Promise<number>;
  allBooks?: Book[];
  allChapters?: Chapter[];
  onJumpToBook?: (bookId: string, chapterId?: string, nodeId?: string) => void;
  onGlobalTaskChange?: (task: GlobalProgressTask | null) => void;
  onRecordStudySeconds: (bookId: string, mode: 'recite', seconds: number) => void;
}

const AutoSizeTableTextarea: React.FC<{
  value: string;
  onChange: (val: string) => void;
  className?: string;
  style?: React.CSSProperties;
  ariaLabel?: string;
}> = ({ value, onChange, className = '', style, ariaLabel }) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const syncHeight = () => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    let prevW = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== prevW) {
        prevW = el.clientWidth;
        syncHeight();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      aria-label={ariaLabel}
      onChange={(e) => {
        const el = e.currentTarget;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
        onChange(el.value);
      }}
      className={`resize-none overflow-hidden whitespace-pre-wrap break-words leading-snug w-full bg-transparent border-0 outline-none p-0 ${className}`}
      style={{
        fieldSizing: 'content',
        ...style,
      } as React.CSSProperties}
    />
  );
};

const MathBlock: React.FC<{ latex: string }> = ({ latex }) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, { displayMode: true, throwOnError: false });
    } catch {
      return latex;
    }
  }, [latex]);
  return (
    <div
      className="my-5 py-3 px-4 overflow-x-auto rounded-xl text-center"
      style={{ background: 'var(--bg-subtle)' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

const EmbeddedImageBlock: React.FC<{ blobId: string; alt?: string; reciteMode: boolean }> = ({
  blobId,
  alt,
  reciteMode,
}) => {
  const [url, setUrl] = useState<string | null>(null);
  const [masked, setMasked] = useState(false);

  useEffect(() => {
    let objUrl: string | null = null;
    void readBinaryBlob(blobId).then((blob) => {
      if (!blob) return;
      objUrl = URL.createObjectURL(new Blob([blob.data], { type: blob.mimeType }));
      setUrl(objUrl);
    });
    return () => {
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [blobId]);

  if (!url) return null;
  const shouldHide = reciteMode && masked;

  return (
    <figure className="my-5">
      <button
        type="button"
        onClick={() => reciteMode && setMasked((m) => !m)}
        className="w-full p-0 bg-transparent border-0 cursor-pointer relative overflow-hidden rounded-xl block"
      >
        <img
          src={url}
          alt={alt ?? '教材插图'}
          className="max-w-full mx-auto rounded-xl block transition-[filter,opacity] duration-200"
          style={{ filter: shouldHide ? 'blur(22px)' : 'none' }}
        />
        {shouldHide && (
          <span
            className="absolute inset-0 flex items-center justify-center font-medium"
            style={{ fontSize: '14px', color: 'var(--ink-primary)', background: 'var(--bg-glass)' }}
          >
            点击显示原图
          </span>
        )}
      </button>
      {alt && (
        <figcaption className="mt-2 text-center" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
          {alt}{reciteMode ? '（点击图片可遮挡自测）' : ''}
        </figcaption>
      )}
    </figure>
  );
};

export const ReaderView: React.FC<ReaderViewProps> = ({
  book,
  chapters,
  highlights,
  settings,
  skills,
  activeProvider,
  initialChapterId,
  initialReciteMode = false,
  initialEditMode = false,
  onBack,
  onUpdateSettings,
  onAddManualHighlight,
  onRemoveHighlight,
  onClearHighlightsBySource,
  onCreateFlashcardFromText,
  onUpdateFlashcard,
  onDeleteFlashcard,
  onRunRuleHighlight,
  onRunAiOrganize,
  onOpenAiSetup,
  onUpdateChapter,
  onCreateChapter,
  onDeleteChapter,
  onMoveChapter,
  onSplitChaptersByDepth2,
  allBooks,
  allChapters,
  onJumpToBook,
  onGlobalTaskChange,
  onRecordStudySeconds,
}) => {
  const sortedChapters = useMemo(() => [...chapters].sort((a, b) => a.order - b.order), [chapters]);
  const [chapterId, setChapterId] = useState(initialChapterId ?? sortedChapters[0]?.id ?? '');
  const activeChapter = sortedChapters.find((c) => c.id === chapterId) ?? sortedChapters[0];

  const [viewMode, setViewMode] = useState<'source' | 'note' | 'split'>('source');
  const [noteViewStyle, setNoteViewStyle] = useState<'outline' | 'mindmap'>('outline');
  const [paneDir, setPaneDir] = useState<'right' | 'left'>('right');
  const [isClosing, setIsClosing] = useState(false);
  const [reciteMode, setReciteMode] = useState(initialReciteMode);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [maskedCells, setMaskedCells] = useState<Set<string>>(new Set());
  const [chromeVisible, setChromeVisible] = useState(true);
  const [tocOpen, setTocOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [wikiToast, setWikiToast] = useState('');
  const [toastActionCard, setToastActionCard] = useState<Flashcard | null>(null);
  const [lastCreatedCard, setLastCreatedCard] = useState<Flashcard | null>(null);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const wikiToastTimerRef = useRef<number | null>(null);

  const libraryBooks = useMemo(() => allBooks ?? [book], [allBooks, book]);
  const libraryChapters = useMemo(() => allChapters ?? chapters, [allChapters, chapters]);

  const knowledgeLinkIndex = useMemo(
    () => buildKnowledgeLinkIndex(libraryBooks, libraryChapters),
    [libraryBooks, libraryChapters]
  );

  const autoLinkTerms = useMemo(
    () => getAutoLinkTerms(knowledgeLinkIndex, activeChapter?.id),
    [knowledgeLinkIndex, activeChapter?.id]
  );

  const showWikiToast = (msg: string, actionCard?: Flashcard | null) => {
    setWikiToast(msg);
    setToastActionCard(actionCard ?? null);
    if (wikiToastTimerRef.current) window.clearTimeout(wikiToastTimerRef.current);
    wikiToastTimerRef.current = window.setTimeout(
      () => {
        setWikiToast('');
        setToastActionCard(null);
      },
      actionCard ? 4500 : 2600
    );
  };

  const handleWikiLinkClick = (rawTarget: string) => {
    const resolved = resolveWikiLink(rawTarget, knowledgeLinkIndex);
    if (!resolved) {
      const bookHit = libraryBooks.find(
        (b) => b.title.trim().toLowerCase() === rawTarget.trim().toLowerCase()
      );
      if (bookHit) {
        const firstCh = libraryChapters
          .filter((c) => c.bookId === bookHit.id)
          .sort((a, b) => a.order - b.order)[0];
        if (firstCh) {
          if (bookHit.id === book.id) {
            handleSelectChapter(firstCh.id);
            showWikiToast(`已跳转至「${firstCh.title}」`);
          } else if (onJumpToBook) {
            onJumpToBook(bookHit.id, firstCh.id);
          }
          return;
        }
      }
      showWikiToast(`暂未找到「${rawTarget}」对应的母标题，可在左侧知识库搜索`);
      return;
    }
    if (resolved.bookId === book.id) {
      const curIdx = sortedChapters.findIndex((c) => c.id === activeChapter?.id);
      const nextIdx = sortedChapters.findIndex((c) => c.id === resolved.chapterId);
      setPaneDir(nextIdx >= curIdx ? 'right' : 'left');
      setChapterId(resolved.chapterId);
      showWikiToast(`已跳转至「${resolved.title}」`);
    } else if (onJumpToBook) {
      onJumpToBook(resolved.bookId, resolved.chapterId, resolved.nodeId);
    }
  };

  const richInlineOpts = useMemo(
    () => ({
      autoLinkTerms: reciteMode ? undefined : autoLinkTerms,
      onWikiLinkClick: handleWikiLinkClick,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reciteMode, autoLinkTerms, knowledgeLinkIndex, book.id, activeChapter?.id]
  );
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [editingChapterTitle, setEditingChapterTitle] = useState('');
  const [typoOpen, setTypoOpen] = useState(false);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pendingDeleteOutline, setPendingDeleteOutline] = useState<{
    blockId: string;
    nodeCount: number;
  } | null>(null);
  const [linkPicker, setLinkPicker] = useState<{
    editor: RichEditorHandle;
    anchorRect: { left: number; top: number; bottom: number; width: number; height: number };
    selectedText: string;
    hasExisting: boolean;
  } | null>(null);
  const [linkTab, setLinkTab] = useState<'internal' | 'external'>('internal');
  const [linkSearchQuery, setLinkSearchQuery] = useState('');
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkUrlError, setLinkUrlError] = useState('');
  const linkPopoverRef = useRef<HTMLDivElement | null>(null);
  const [linkPopoverPos, setLinkPopoverPos] = useState<{ left: number; top: number } | null>(null);
  const [tagPicker, setTagPicker] = useState<{
    editor: RichEditorHandle;
    anchorRect: { left: number; top: number; bottom: number; width: number; height: number };
  } | null>(null);
  const [tagInput, setTagInput] = useState('');
  const tagPopoverRef = useRef<HTMLDivElement | null>(null);
  const [tagPopoverPos, setTagPopoverPos] = useState<{ left: number; top: number } | null>(null);
  const [sourceFilter, setSourceFilter] = useState<Record<Highlight['source'], boolean>>({
    import: true,
    rule: true,
    ai: true,
    manual: true,
  });

  // Always-editable by default; locked when user locks or during active reciteMode
  const isLockedSetting = Boolean(settings.editorLocked);
  const effectiveLocked = reciteMode || isLockedSetting;
  const editMode = !effectiveLocked;

  const activeOutlineEditorRef = useRef<RichEditorHandle | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  const [activeFormats, setActiveFormats] = useState<ActiveFormatState>(DEFAULT_ACTIVE_FORMATS);
  const [expandSignal, setExpandSignal] = useState(0);
  const [collapseSignal, setCollapseSignal] = useState(0);

  const closeLinkPicker = () => {
    setLinkPicker(null);
    setLinkPopoverPos(null);
    setLinkUrlError('');
    setToolbarOverlayOpen(false);
  };

  const closeTagPicker = () => {
    setTagPicker(null);
    setTagPopoverPos(null);
    setTagInput('');
    setToolbarOverlayOpen(false);
  };

  useEffect(() => {
    return () => setToolbarOverlayOpen(false);
  }, []);

  useEffect(() => {
    if (!editMode) {
      closeLinkPicker();
      closeTagPicker();
    }
  }, [editMode]);

  useEffect(() => {
    closeLinkPicker();
    closeTagPicker();
  }, [activeChapter?.id, viewMode]);

  useEffect(() => {
    if (!linkPicker) return;
    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-link-popover="true"]')) return;
      if (target.closest('[data-link-toolbar-trigger="true"]')) return;
      closeLinkPicker();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLinkPicker();
      }
    };
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [linkPicker]);

  useEffect(() => {
    if (!tagPicker) return;
    const onOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-tag-popover="true"]')) return;
      if (target.closest('[data-tag-toolbar-trigger="true"]')) return;
      closeTagPicker();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTagPicker();
      }
    };
    document.addEventListener('pointerdown', onOutsidePointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onOutsidePointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [tagPicker]);

  useLayoutEffect(() => {
    if (!linkPicker || typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(320, vw - 24);
    const popH = linkPopoverRef.current?.offsetHeight || 280;
    const left = Math.min(Math.max(12, linkPicker.anchorRect.left), vw - popW - 12);
    let top: number;
    if (linkPicker.anchorRect.bottom + 8 + popH <= vh - 12) {
      top = linkPicker.anchorRect.bottom + 8;
    } else if (linkPicker.anchorRect.top - 8 - popH >= 12) {
      top = linkPicker.anchorRect.top - 8 - popH;
    } else {
      top = Math.max(12, Math.min(linkPicker.anchorRect.bottom + 8, vh - popH - 12));
    }
    setLinkPopoverPos({ left, top });
  }, [linkPicker, linkTab, linkSearchQuery, linkUrlError]);

  const availableTags = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const pushTags = (tags?: string[]) => {
      if (!tags) return;
      for (const raw of tags) {
        const cleaned = raw.trim().replace(/^#+/, '').trim();
        if (!cleaned || cleaned === '标签' || seen.has(cleaned)) continue;
        seen.add(cleaned);
        out.push(cleaned);
      }
    };
    pushTags(book.tags);
    for (const b of libraryBooks) {
      if (b.id !== book.id) pushTags(b.tags);
    }
    return out;
  }, [book.id, book.tags, libraryBooks]);

  useLayoutEffect(() => {
    if (!tagPicker || typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(300, vw - 24);
    const popH = tagPopoverRef.current?.offsetHeight || 160;
    const left = Math.min(Math.max(12, tagPicker.anchorRect.left), vw - popW - 12);
    let top: number;
    if (tagPicker.anchorRect.bottom + 8 + popH <= vh - 12) {
      top = tagPicker.anchorRect.bottom + 8;
    } else if (tagPicker.anchorRect.top - 8 - popH >= 12) {
      top = tagPicker.anchorRect.top - 8 - popH;
    } else {
      top = Math.max(12, Math.min(tagPicker.anchorRect.bottom + 8, vh - popH - 12));
    }
    setTagPopoverPos({ left, top });
  }, [tagPicker, availableTags.length, tagInput]);

  const internalLinkCandidates = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      subtitle: string;
      kind: 'book' | 'chapter' | 'heading';
      isCurrentBook: boolean;
    }> = [];
    const seen = new Set<string>();
    const bookMap = new Map(libraryBooks.map((b) => [b.id, b.title]));

    const pushItem = (item: {
      id: string;
      title: string;
      subtitle: string;
      kind: 'book' | 'chapter' | 'heading';
      isCurrentBook: boolean;
    }) => {
      const key = item.title.trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };

    for (const ch of libraryChapters) {
      const bTitle = bookMap.get(ch.bookId) ?? '未命名笔记';
      pushItem({
        id: `ch-${ch.id}`,
        title: ch.title.trim(),
        subtitle: bTitle,
        kind: 'chapter',
        isCurrentBook: ch.bookId === book.id,
      });
    }

    for (const target of knowledgeLinkIndex.values()) {
      if (target.nodeId) {
        pushItem({
          id: `node-${target.chapterId}-${target.nodeId}-${target.title}`,
          title: target.title.trim(),
          subtitle: `${target.bookTitle} / ${target.chapterTitle}`,
          kind: 'heading',
          isCurrentBook: target.bookId === book.id,
        });
      }
    }

    for (const b of libraryBooks) {
      pushItem({
        id: `book-${b.id}`,
        title: b.title.trim(),
        subtitle: `共 ${b.chapterCount} 章`,
        kind: 'book',
        isCurrentBook: b.id === book.id,
      });
    }

    items.sort((a, b) => Number(b.isCurrentBook) - Number(a.isCurrentBook));
    return items;
  }, [libraryBooks, libraryChapters, knowledgeLinkIndex, book.id]);

  const filteredLinkCandidates = useMemo(() => {
    const q = linkSearchQuery.trim().toLowerCase();
    if (!q) return internalLinkCandidates.slice(0, 30);
    return internalLinkCandidates
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [internalLinkCandidates, linkSearchQuery]);

  // Sync toolbar active-format highlight with live cursor/selection
  useEffect(() => {
    if (!editMode) return;
    const syncFormats = () => {
      const ed = activeOutlineEditorRef.current;
      if (!ed) {
        setActiveFormats(DEFAULT_ACTIVE_FORMATS);
        return;
      }
      setActiveFormats(ed.getActiveFormats());
    };
    document.addEventListener('selectionchange', syncFormats);
    document.addEventListener('keyup', syncFormats);
    document.addEventListener('mouseup', syncFormats);
    return () => {
      document.removeEventListener('selectionchange', syncFormats);
      document.removeEventListener('keyup', syncFormats);
      document.removeEventListener('mouseup', syncFormats);
    };
  }, [editMode]);

  // Narrow viewport (<768px) automatically falls back from split mode to source mode
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const handleNarrow = () => {
      if (mq.matches) {
        setViewMode((prev) => (prev === 'split' ? 'source' : prev));
      }
    };
    handleNarrow();
    mq.addEventListener?.('change', handleNarrow);
    return () => mq.removeEventListener?.('change', handleNarrow);
  }, []);

  // If opened explicitly in edit mode and currently locked, unlock for this session
  useEffect(() => {
    if (initialEditMode && settings.editorLocked) {
      onUpdateSettings({ editorLocked: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scroll reader smoothly to top when switching chapters or books
  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [book.id, activeChapter?.id]);

  const handleFormatActionRef = useRef<(action: InlineFormatAction) => void>(() => {});

  // Global Ctrl/Cmd + L (lock), Ctrl/Cmd + / (collapse toolbar), and Ctrl/Cmd + Shift + K (make card) shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        onUpdateSettings({ editorLocked: !settings.editorLocked });
      } else if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        setToolbarCollapsed((v) => !v);
      } else if (
        editMode &&
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'k'
      ) {
        e.preventDefault();
        handleFormatActionRef.current({ type: 'makeCard' });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, settings.editorLocked, onUpdateSettings]);

  const [selectedSkillId, setSelectedSkillId] = useState(settings.activeSkillId || skills[0]?.id || '');
  const [runScope, setRunScope] = useState<'chapter' | 'selected' | 'book'>('chapter');
  const [selectedChapterIds, setSelectedChapterIds] = useState<Set<string>>(() =>
    new Set(activeChapter ? [activeChapter.id] : [])
  );
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStates, setAiStates] = useState<ChapterRunProgress[]>([]);
  const [aiNotice, setAiNotice] = useState('');
  const [ruleBusy, setRuleBusy] = useState(false);
  const [splittingChapters, setSplittingChapters] = useState(false);
  const aiAbortRef = useRef<AbortController | null>(null);

  const aiDoneCount = useMemo(
    () => aiStates.filter((s) => s.status === 'done' || s.status === 'cached' || s.status === 'error' || s.status === 'aborted').length,
    [aiStates]
  );
  const aiTotalCount = aiStates.length;

  useEffect(() => {
    if (!onGlobalTaskChange) return;
    if (aiBusy) {
      onGlobalTaskChange({
        kind: 'ai',
        active: true,
        label: `AI 整理《${book.title}》`,
        done: aiDoneCount,
        total: aiTotalCount,
        onAbort: () => aiAbortRef.current?.abort(),
        onOpenDetails: () => setAiSheetOpen(true),
      });
    } else if (ruleBusy) {
      onGlobalTaskChange({
        kind: 'rule',
        active: true,
        label: `本地规则整理《${book.title}》`,
        done: 0,
        total: 1,
        onOpenDetails: () => setAiSheetOpen(true),
      });
    } else if (aiNotice) {
      onGlobalTaskChange({
        kind: aiStates.length > 0 ? 'ai' : 'rule',
        active: false,
        label: `整理完成 · 《${book.title}》`,
        done: aiTotalCount || 1,
        total: aiTotalCount || 1,
        notice: aiNotice,
        onOpenDetails: () => setAiSheetOpen(true),
      });
    }
  }, [aiBusy, ruleBusy, aiDoneCount, aiTotalCount, aiNotice, aiStates.length, book.title, onGlobalTaskChange]);

  // Local debounced draft for instant 60fps editing
  const [draftNoteMd, setDraftNoteMd] = useState<string>(() =>
    stripSentenceIdsFromNote(activeChapter?.structuredNoteMd ?? '')
  );
  const [draftBlocks, setDraftBlocks] = useState<RichBlock[]>(activeChapter?.blocks ?? []);
  const draftBlocksRef = useRef<RichBlock[]>(draftBlocks);
  draftBlocksRef.current = draftBlocks;
  const saveTimerRef = useRef<number | null>(null);
  const paragraphEditorsRef = useRef<Map<string, RichEditorHandle>>(new Map());
  const [autoFocusBlockId, setAutoFocusBlockId] = useState<string | null>(null);
  const [autoFocusAtEnd, setAutoFocusAtEnd] = useState(false);
  const [autoFocusOutlineNodeId, setAutoFocusOutlineNodeId] = useState<string | null>(null);
  const focusSeqRef = useRef(0);
  const [focusRequest, setFocusRequest] = useState<{ id: string; offset?: number | 'end'; seq: number } | null>(null);

  useEffect(() => {
    setDraftNoteMd(stripSentenceIdsFromNote(activeChapter?.structuredNoteMd ?? ''));
    const nextBlocks = activeChapter?.blocks ?? [];
    draftBlocksRef.current = nextBlocks;
    setDraftBlocks(nextBlocks);
    setAutoFocusBlockId(null);
    setAutoFocusOutlineNodeId(null);
    setFocusRequest(null);
  }, [activeChapter?.id, activeChapter?.structuredNoteMd, activeChapter?.blocks]);

  useEffect(() => {
    if (!editMode || !activeChapter || draftBlocks.length > 0) return;
    const blankPara: RichBlock = {
      id: `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'paragraph',
      text: '',
    };
    draftBlocksRef.current = [blankPara];
    setDraftBlocks([blankPara]);
  }, [editMode, activeChapter?.id, draftBlocks.length]);

  const scheduleChapterSave = (patch: Partial<Chapter>) => {
    if (!activeChapter || !onUpdateChapter) return;
    const merged: Chapter = {
      ...activeChapter,
      blocks: patch.blocks ?? draftBlocksRef.current,
      structuredNoteMd: patch.structuredNoteMd ?? draftNoteMd,
      ...patch,
    };
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void onUpdateChapter(merged);
    }, 320);
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const editableOutlineNodes = useMemo(
    () => extractEditableOutlineFromMarkdown(draftNoteMd, activeChapter?.id ?? ''),
    [draftNoteMd, activeChapter?.id]
  );

  const handleUpdateOutlineNotes = (nextNodes: OutlineNode[]) => {
    if (!activeChapter) return;
    const nextMd = serializeOutlineToMarkdown(nextNodes, activeChapter.title);
    setDraftNoteMd(nextMd);
    scheduleChapterSave({ structuredNoteMd: nextMd });
  };

  const handleUpdateBlock = (blockId: string, updater: (b: RichBlock) => RichBlock) => {
    const cur = draftBlocksRef.current;
    if (!cur.some((b) => b.id === blockId)) return;
    const nextBlocks = cur.map((b) => (b.id === blockId ? updater(b) : b));
    draftBlocksRef.current = nextBlocks;
    setDraftBlocks(nextBlocks);
    scheduleChapterSave({ blocks: nextBlocks });
  };

  const handleDeleteBlock = (blockId: string) => {
    const nextBlocks = draftBlocksRef.current.filter((b) => b.id !== blockId);
    draftBlocksRef.current = nextBlocks;
    setDraftBlocks(nextBlocks);
    scheduleChapterSave({ blocks: nextBlocks });
  };

  const isOutlineBlockEmpty = (items: OutlineNode[]): boolean => {
    if (items.length === 0) return true;
    if (items.length === 1) {
      const first = items[0];
      return !first.text.trim() && !(first.note?.trim()) && first.children.length === 0;
    }
    return false;
  };

  const handleRequestDeleteOutline = (blockId: string, items: OutlineNode[]) => {
    if (isOutlineBlockEmpty(items)) {
      handleDeleteBlock(blockId);
      return;
    }
    setPendingDeleteOutline({
      blockId,
      nodeCount: countOutlineNodesRecursive(items),
    });
  };

  const getCleanLengthFromMarkdown = (md: string): number => {
    if (typeof document === 'undefined') return md.length;
    const div = document.createElement('div');
    div.innerHTML = inlineTokensToHtml(md);
    return div.textContent?.length ?? 0;
  };

  const handleParagraphKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    blockId: string,
    currentMd: string
  ) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const editor =
        paragraphEditorsRef.current.get(blockId) ??
        (activeOutlineEditorRef.current?.id === blockId ? activeOutlineEditorRef.current : null);
      const split = editor?.splitAtCaret();
      const beforeMd = split ? split.beforeMarkdown : currentMd;
      const afterMd = split ? split.afterMarkdown : '';
      editor?.setContent(beforeMd);

      const cur = draftBlocksRef.current;
      const idx = cur.findIndex((b) => b.id === blockId);
      if (idx < 0) return;

      const newBlockId = `blk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const nextBlocks = [...cur];
      const target = nextBlocks[idx];
      if (target.type === 'paragraph') {
        nextBlocks[idx] = { ...target, text: beforeMd };
      }
      nextBlocks.splice(idx + 1, 0, { id: newBlockId, type: 'paragraph', text: afterMd });
      draftBlocksRef.current = nextBlocks;
      setAutoFocusAtEnd(false);
      setAutoFocusBlockId(newBlockId);
      setDraftBlocks(nextBlocks);
      scheduleChapterSave({ blocks: nextBlocks });
      return;
    }

    if (e.key === 'Backspace' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const editor =
        paragraphEditorsRef.current.get(blockId) ??
        (activeOutlineEditorRef.current?.id === blockId ? activeOutlineEditorRef.current : null);
      const split = editor?.splitAtCaret();
      if (!split || !split.isAtStart) return;

      const cur = draftBlocksRef.current;
      const idx = cur.findIndex((b) => b.id === blockId);
      if (idx < 0) return;

      const isEmpty = currentMd === '' && (editor?.getCleanText() ?? '') === '';
      if (isEmpty && cur.length > 1) {
        e.preventDefault();
        let prevParaId: string | null = null;
        for (let i = idx - 1; i >= 0; i -= 1) {
          if (cur[i].type === 'paragraph') {
            prevParaId = cur[i].id;
            break;
          }
        }
        const nextBlocks = cur.filter((_, i) => i !== idx);
        draftBlocksRef.current = nextBlocks;
        setDraftBlocks(nextBlocks);
        scheduleChapterSave({ blocks: nextBlocks });
        if (prevParaId) {
          focusSeqRef.current += 1;
          setFocusRequest({ id: prevParaId, offset: 'end', seq: focusSeqRef.current });
        }
        return;
      }

      if (idx > 0 && cur[idx - 1].type === 'paragraph') {
        e.preventDefault();
        const prevPara = cur[idx - 1] as Extract<RichBlock, { type: 'paragraph' }>;
        const prevEditor = paragraphEditorsRef.current.get(prevPara.id);
        const junctionOffset =
          prevEditor && prevEditor.element.isConnected
            ? prevEditor.getCleanText().length
            : getCleanLengthFromMarkdown(prevPara.text);
        const mergedMd = `${prevPara.text}${currentMd}`;
        prevEditor?.setContent(mergedMd);

        const nextBlocks = cur
          .filter((_, i) => i !== idx)
          .map((b) => (b.id === prevPara.id && b.type === 'paragraph' ? { ...b, text: mergedMd } : b));
        draftBlocksRef.current = nextBlocks;
        setDraftBlocks(nextBlocks);
        scheduleChapterSave({ blocks: nextBlocks });
        focusSeqRef.current += 1;
        setFocusRequest({ id: prevPara.id, offset: junctionOffset, seq: focusSeqRef.current });
      }
    }
  };

  // Floating selection helper for manual highlighting
  const [pendingSelection, setPendingSelection] = useState<{
    blockId: string;
    text: string;
    startOffset: number;
    endOffset: number;
    fullText: string;
  } | null>(null);

  const handleCloseReader = () => {
    if (isClosing) return;
    setIsClosing(true);
    window.setTimeout(() => {
      onBack();
    }, 340);
  };

  const handleChangeViewMode = (next: 'source' | 'note' | 'split') => {
    if (next === viewMode) return;
    const order = { source: 0, note: 1, split: 2 };
    setPaneDir(order[next] >= order[viewMode] ? 'right' : 'left');
    setViewMode(next);
  };

  const handleSelectChapter = (nextId: string) => {
    const curIdx = sortedChapters.findIndex((c) => c.id === activeChapter?.id);
    const nextIdx = sortedChapters.findIndex((c) => c.id === nextId);
    setPaneDir(nextIdx >= curIdx ? 'right' : 'left');
    setChapterId(nextId);
  };

  // Anti-idle active recitation timer
  const timerRef = useRef<AntiIdleStudyTimer>(new AntiIdleStudyTimer());
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!reciteMode) return;
    timerRef.current.reset();
    setElapsedSec(0);
    const onVis = () => timerRef.current.setPaused(document.hidden);
    const onInteract = () => timerRef.current.recordInteraction();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointerdown', onInteract, { passive: true });
    window.addEventListener('scroll', onInteract, { passive: true });
    const interval = window.setInterval(() => {
      setElapsedSec(timerRef.current.tick());
    }, 1000);
    return () => {
      const total = timerRef.current.getActiveSeconds();
      if (total >= 3) onRecordStudySeconds(book.id, 'recite', total);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointerdown', onInteract);
      window.removeEventListener('scroll', onInteract);
      window.clearInterval(interval);
    };
  }, [reciteMode, book.id, onRecordStudySeconds]);

  const rawChapterHighlights = useMemo(
    () => highlights.filter((h) => h.chapterId === activeChapter?.id),
    [highlights, activeChapter?.id]
  );

  const sourceCounts = useMemo(() => {
    const counts: Record<Highlight['source'], number> = { import: 0, rule: 0, ai: 0, manual: 0 };
    for (const h of rawChapterHighlights) counts[h.source] += 1;
    return counts;
  }, [rawChapterHighlights]);

  const chapterHighlights = useMemo(
    () => rawChapterHighlights.filter((h) => sourceFilter[h.source]),
    [rawChapterHighlights, sourceFilter]
  );

  const selectedSkill = skills.find((s) => s.id === selectedSkillId) ?? skills[0];
  const targetAiChapters = useMemo(() => {
    if (runScope === 'book') return sortedChapters;
    if (runScope === 'selected') return sortedChapters.filter((c) => selectedChapterIds.has(c.id));
    return activeChapter ? [activeChapter] : [];
  }, [runScope, sortedChapters, selectedChapterIds, activeChapter]);

  const costEstimate = useMemo(() => {
    if (!activeProvider || !selectedSkill || targetAiChapters.length === 0) return null;
    return estimateBatchCost(targetAiChapters, selectedSkill, activeProvider);
  }, [activeProvider, selectedSkill, targetAiChapters]);

  const canSplitByDepth2 = useMemo(() => {
    if (!onSplitChaptersByDepth2) return false;
    return sortedChapters.some((ch) =>
      ch.blocks.some((b) => b.type === 'outline' && b.items.some((n) => n.children.length > 0))
    );
  }, [onSplitChaptersByDepth2, sortedChapters]);

  const handleToggleNodeHighlight = (nodeId: string, text: string) => {
    if (!activeChapter) return;
    const clean = text.trim();
    if (!clean) return;
    const existing = rawChapterHighlights.find(
      (h) => h.blockId === nodeId || (h.text === clean && h.blockId.startsWith('node-'))
    );
    if (existing) {
      onRemoveHighlight(existing.id);
    } else {
      onAddManualHighlight(activeChapter.id, nodeId, clean, 0, clean.length);
    }
  };

  const handleFormatAction = (action: InlineFormatAction) => {
    if (action.type === 'insertTable') {
      const headerRow = `| ${Array.from({ length: action.cols }, (_, i) => `列 ${i + 1}`).join(' | ')} |`;
      const sepRow = `| ${Array.from({ length: action.cols }, () => '---').join(' | ')} |`;
      const bodyRows = Array.from({ length: Math.max(1, action.rows - 1) }, (_, r) =>
        `| ${Array.from({ length: action.cols }, (_, c) => `R${r + 1}C${c + 1}`).join(' | ')} |`
      );
      const tableBlock: RichBlock = {
        id: `tbl-${Date.now()}`,
        type: 'table',
        headers: Array.from({ length: action.cols }, (_, i) => `列 ${i + 1}`),
        rows: Array.from({ length: Math.max(1, action.rows - 1) }, (_, r) =>
          Array.from({ length: action.cols }, (_, c) => `单元格 ${r + 1}-${c + 1}`)
        ),
      };
      const liveEditor =
        activeOutlineEditorRef.current && activeOutlineEditorRef.current.element.isConnected
          ? activeOutlineEditorRef.current
          : null;
      const split = liveEditor?.splitAtCaret() ?? null;
      if (
        liveEditor &&
        split &&
        !split.isAtStart &&
        !split.isAtEnd &&
        split.beforeMarkdown.trim().length > 0 &&
        split.afterMarkdown.trim().length > 0
      ) {
        liveEditor.setContent(split.beforeMarkdown);
      }
      if (viewMode === 'note') {
        const mdTable = [headerRow, sepRow, ...bodyRows].join('\n');
        const nextMd = insertTableIntoNoteMarkdown(
          draftNoteMd,
          mdTable,
          activeChapter?.id ?? '',
          liveEditor?.id,
          liveEditor?.getText(),
          split
        );
        setDraftNoteMd(nextMd);
        scheduleChapterSave({ structuredNoteMd: nextMd });
      } else {
        const nextBlocks = insertTableIntoBlocks(draftBlocksRef.current, tableBlock, liveEditor?.id, split);
        draftBlocksRef.current = nextBlocks;
        setDraftBlocks(nextBlocks);
        scheduleChapterSave({ blocks: nextBlocks });
      }
      return;
    }

    if (action.type === 'insertOutline') {
      const liveEditor =
        activeOutlineEditorRef.current && activeOutlineEditorRef.current.element.isConnected
          ? activeOutlineEditorRef.current
          : null;
      const split = liveEditor?.splitAtCaret() ?? null;
      if (
        liveEditor &&
        split &&
        !split.isAtStart &&
        !split.isAtEnd &&
        split.beforeMarkdown.trim().length > 0 &&
        split.afterMarkdown.trim().length > 0
      ) {
        liveEditor.setContent(split.beforeMarkdown);
      }
      if (viewMode === 'note' || (viewMode === 'split' && liveEditor?.id.startsWith('note-'))) {
        const res = insertBulletIntoNoteMarkdown(
          draftNoteMd,
          activeChapter?.id ?? '',
          liveEditor?.id,
          liveEditor?.getText(),
          split
        );
        setDraftNoteMd(res.markdown);
        setAutoFocusOutlineNodeId(res.insertedNodeId);
        scheduleChapterSave({ structuredNoteMd: res.markdown });
      } else {
        const firstNodeId = createOutlineNodeId();
        const outlineBlock: RichBlock = {
          id: `blk-${Date.now()}`,
          type: 'outline',
          items: [{ id: firstNodeId, text: '', children: [] }],
        };
        const nextBlocks = insertBlockAtCursor(
          draftBlocksRef.current,
          outlineBlock,
          liveEditor?.id,
          split
        );
        draftBlocksRef.current = nextBlocks;
        setAutoFocusOutlineNodeId(firstNodeId);
        setDraftBlocks(nextBlocks);
        scheduleChapterSave({ blocks: nextBlocks });
      }
      return;
    }

    const editor = activeOutlineEditorRef.current;
    if (!editor || !editor.element.isConnected) {
      showWikiToast('请先点击需要编辑的段落或大纲节点');
      return;
    }

    if (action.type === 'insertTag' && !action.tag) {
      if (tagPicker) {
        closeTagPicker();
        return;
      }
      if (linkPicker) closeLinkPicker();
      editor.saveSelection();
      const res = editor.applyFormat(action);
      if (res?.noSelection) {
        const rect = editor.getSelectionRect();
        const anchorRect = rect
          ? { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }
          : { left: 24, top: 140, bottom: 164, width: 120, height: 24 };
        setToolbarOverlayOpen(true);
        setTagInput('');
        setTagPicker({ editor, anchorRect });
        return;
      }
      setActiveFormats(editor.getActiveFormats());
      return;
    }

    if (action.type === 'wikilink' && !action.target && !action.url && !action.remove) {
      if (linkPicker) {
        closeLinkPicker();
        return;
      }
      if (tagPicker) closeTagPicker();
      editor.saveSelection();
      const formats = editor.getActiveFormats();
      if (!editor.hasSelection() && !formats.hasSelection) {
        showWikiToast('请先选中需要添加链接的文字');
        return;
      }
      const rect = editor.getSelectionRect();
      const anchorRect = rect
        ? { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height }
        : { left: 24, top: 140, bottom: 164, width: 120, height: 24 };
      setToolbarOverlayOpen(true);
      setLinkTab('internal');
      setLinkSearchQuery('');
      setLinkUrlInput('');
      setLinkUrlError('');
      setLinkPicker({
        editor,
        anchorRect,
        selectedText: editor.getSelectedText().trim(),
        hasExisting: formats.wikilink,
      });
      return;
    }

    if (action.type === 'makeCard' || action.type === 'makeMultiClozeCard') {
      if (!activeChapter) return;
      const cleanText = editor.getCleanText();
      const rawMarkdown = editor.getText();
      const runMultiCloze = () => {
        const blockHighlights = chapterHighlights
          .filter((h) => h.blockId === editor.id)
          .map((h) => ({ text: h.text, start: h.startOffset, end: h.endOffset }));
        const inlineSpans = extractInlineHighlightSpans(rawMarkdown).map((s) => ({
          text: s.text,
          start: s.start,
          end: s.end,
        }));
        const built = buildMultiClozeCard(cleanText, [...blockHighlights, ...inlineSpans]);
        if (built.blankCount === 0) {
          return null;
        }
        void Promise.resolve(
          onCreateFlashcardFromText(activeChapter.id, built.front, built.back, built.sourceExcerpt)
        ).then((created) => {
          if (created) setLastCreatedCard(created);
          showWikiToast(`已将本段 ${built.blankCount} 处挖空合并为 1 张闪卡`, created ?? null);
        });
        return built;
      };

      if (action.type === 'makeMultiClozeCard') {
        const res = runMultiCloze();
        if (!res) {
          showWikiToast('当前段落暂无高亮，请先划重点或选中词语制卡');
        }
        return;
      }

      const offsets = editor.getSelectionOffsets();
      if (offsets && offsets.end > offsets.start) {
        const selected = cleanText.slice(offsets.start, offsets.end).trim();
        if (selected.length > 0) {
          const extracted = extractSentenceAroundSelection(cleanText, offsets.start, offsets.end);
          void Promise.resolve(
            onCreateFlashcardFromText(
              activeChapter.id,
              extracted.front,
              extracted.back,
              extracted.sourceExcerpt
            )
          ).then((created) => {
            if (created) setLastCreatedCard(created);
            showWikiToast('已生成挖空闪卡', created ?? null);
          });
          return;
        }
      }

      const fallbackMulti = runMultiCloze();
      if (!fallbackMulti) {
        showWikiToast('请先选中要挖空的词，或先给本段划重点');
      }
      return;
    }

    if (action.type === 'addChild') { editor.addChild?.(); return; }
    if (action.type === 'indent') { editor.indent?.(); return; }
    if (action.type === 'outdent') { editor.outdent?.(); return; }
    if (action.type === 'toggleNote') { editor.toggleNote?.(); return; }
    if (action.type === 'toggleTodo') { editor.toggleTodo?.(); return; }
    if (action.type === 'duplicateNode') { editor.duplicateNode?.(); return; }
    if (action.type === 'deleteNode') { editor.deleteNode?.(); return; }
    if (action.type === 'undo') { editor.undo?.(); return; }
    if (action.type === 'redo') { editor.redo?.(); return; }

    const res = editor.applyFormat(action);
    if (res?.noSelection) {
      showWikiToast('请先选中文字再设置格式');
      return;
    }
    setActiveFormats(editor.getActiveFormats());
    if (
      action.type === 'highlight' &&
      activeChapter &&
      res?.selectedCleanText &&
      res.start !== undefined &&
      res.end !== undefined
    ) {
      const selected = res.selectedCleanText.trim();
      if (selected.length >= 1) {
        onAddManualHighlight(activeChapter.id, editor.id, selected, res.start, res.end);
      }
    }
  };
  handleFormatActionRef.current = handleFormatAction;

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const getHighlightStyle = (source?: Highlight['source']): React.CSSProperties => {
    if (source === 'import') {
      return {
        background: 'var(--hl-import-bg)',
        borderBottom: '1.5px solid var(--hl-import-line)',
        color: 'var(--ink-primary)',
      };
    }
    if (source === 'rule') {
      return {
        background: 'var(--hl-rule-bg)',
        borderBottom: '1.5px dotted var(--hl-rule-line)',
        color: 'var(--ink-primary)',
      };
    }
    if (source === 'ai') {
      return {
        background: 'var(--hl-ai-bg)',
        borderBottom: '1.5px solid var(--hl-ai-line)',
        color: 'var(--ink-primary)',
      };
    }
    return {
      background: 'var(--highlight-bg)',
      borderBottom: '1.5px solid var(--highlight-line)',
      color: 'var(--ink-primary)',
    };
  };

  const getSourceLabel = (source?: Highlight['source']): string => {
    if (source === 'import') return '幕布/导入重点';
    if (source === 'rule') return '规则重点';
    if (source === 'ai') return 'AI 重点';
    if (source === 'manual') return '手划重点';
    return '整理笔记重点';
  };

  // True inline <span role="button"> prevents <button> box wrapping that stranded trailing punctuation on its own line
  const renderHighlightButton = (
    id: string,
    sliceText: string,
    removable: boolean,
    source?: Highlight['source']
  ) => {
    const isMasked = reciteMode && !revealedIds.has(id);
    return (
      <span
        key={id}
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          if (reciteMode) {
            toggleReveal(id);
          } else if (removable && window.confirm('移除这条重点？')) {
            onRemoveHighlight(id);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            if (reciteMode) toggleReveal(id);
          }
        }}
        className={`cursor-pointer ${isMasked ? 'px-1 py-0.5 rounded-[4px]' : 'rounded-[2px]'}`}
        style={
          isMasked
            ? {
                display: 'inline',
                boxDecorationBreak: 'clone',
                WebkitBoxDecorationBreak: 'clone',
                background: 'var(--cloze-bg)',
                border: '0.5px solid var(--cloze-border)',
                color: 'transparent',
                textShadow: 'none',
                userSelect: 'none',
                transition: 'background-color 180ms ease, color 160ms ease, border-color 180ms ease',
              }
            : {
                display: 'inline',
                boxDecorationBreak: 'clone',
                WebkitBoxDecorationBreak: 'clone',
                ...getHighlightStyle(source),
                transition: 'background-color 180ms ease, color 160ms ease, border-color 180ms ease',
              }
        }
        title={reciteMode ? '点击显隐答案' : `${getSourceLabel(source)}${removable ? ' · 点击移除' : ''}`}
      >
        {sliceText.replace(/==/g, '')}
      </span>
    );
  };

  const renderHighlightedText = (blockId: string, text: string): React.ReactNode => {
    const hls = chapterHighlights
      .filter((h) => h.blockId === blockId && h.startOffset >= 0 && h.endOffset <= text.length && h.endOffset > h.startOffset)
      .sort((a, b) => a.startOffset - b.startOffset);

    if (hls.length === 0) return renderRichInlineTokens(text, blockId, richInlineOpts);
    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    for (const h of hls) {
      if (h.startOffset < cursor) continue;
      if (h.startOffset > cursor) {
        nodes.push(renderRichInlineTokens(text.slice(cursor, h.startOffset), `${blockId}-p-${cursor}`, richInlineOpts));
      }
      nodes.push(renderHighlightButton(h.id, text.slice(h.startOffset, h.endOffset), true, h.source));
      cursor = h.endOffset;
    }
    if (cursor < text.length) nodes.push(renderRichInlineTokens(text.slice(cursor), `${blockId}-tail`, richInlineOpts));
    return nodes;
  };

  const extractStructuredNoteSegments = (
    chId: string,
    lineIdx: number,
    rawBody: string
  ): {
    cleanText: string;
    blockId: string;
    spans: Array<{ id: string; start: number; end: number; removable: boolean; source?: Highlight['source'] }>;
  } => {
    const blockId = `note-${chId}-${lineIdx}`;
    const explicitSpans: Array<{ id: string; start: number; end: number; removable: boolean; source?: Highlight['source'] }> = [];
    let cleanText = '';
    const normalizedWikilinks = rawBody.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => alias ?? target);
    const tokenRe = /(==([^=\n]+)==|\*\*([^*\n]+)\*\*)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = tokenRe.exec(normalizedWikilinks)) !== null) {
      cleanText += normalizedWikilinks.slice(last, m.index);
      const inner = m[2] ?? m[3] ?? '';
      const start = cleanText.length;
      cleanText += inner;
      const end = cleanText.length;
      const after = normalizedWikilinks.slice(m.index + m[0].length);
      const isCueBeforeColon = Boolean(m[3]) && /^\s*[:：]/.test(after);
      if (inner.trim().length >= 2 && !isCueBeforeColon) {
        explicitSpans.push({ id: `${blockId}-md-${start}`, start, end, removable: false, source: 'ai' });
      }
      last = m.index + m[0].length;
    }
    cleanText += normalizedWikilinks.slice(last);

    const spans: Array<{ id: string; start: number; end: number; removable: boolean; source?: Highlight['source'] }> = [];
    const addIfFree = (cand: { id: string; start: number; end: number; removable: boolean; source?: Highlight['source'] }) => {
      if (cand.end <= cand.start || cand.start < 0 || cand.end > cleanText.length) return;
      if (spans.some((s) => !(cand.end <= s.start || cand.start >= s.end))) return;
      spans.push(cand);
    };

    // 1) Highlights saved directly on this note line
    chapterHighlights
      .filter((h) => h.blockId === blockId)
      .forEach((h) => addIfFree({ id: h.id, start: h.startOffset, end: h.endOffset, removable: true, source: h.source }));

    // 2) Explicit ==highlight== or inline **key** spans
    explicitSpans.forEach(addIfFree);

    // 3) Concept-definition line: keep cue before colon visible, mask explanation after colon
    const colonIdx = cleanText.indexOf('：');
    if (colonIdx > 0 && colonIdx <= 28) {
      const restStart = colonIdx + 1;
      const restEnd = cleanText.replace(/[。；！？]+$/, '').length;
      const rest = cleanText.slice(restStart, restEnd).trim();
      if (rest.length >= 2) {
        const leading = cleanText.slice(restStart, restEnd).indexOf(rest);
        addIfFree({
          id: `${blockId}-def`,
          start: restStart + leading,
          end: restStart + leading + rest.length,
          removable: false,
          source: 'rule',
        });
      }
    } else {
      // 4) Sync exact source-highlight phrase matches inside the note line (preserving original source)
      for (const h of chapterHighlights) {
        if (h.blockId.startsWith('note-') || h.text.trim().length < 2) continue;
        const pos = cleanText.indexOf(h.text);
        if (pos >= 0) {
          addIfFree({
            id: `${blockId}-sync-${h.id}`,
            start: pos,
            end: pos + h.text.length,
            removable: false,
            source: h.source,
          });
        }
      }
    }

    spans.sort((a, b) => a.start - b.start);
    return { cleanText, blockId, spans };
  };

  const parsedNoteSegments = useMemo(() => {
    const chId = activeChapter?.id ?? '';
    if (!chId || !draftNoteMd.trim()) return [];
    return parseStructuredNoteToSegments(draftNoteMd, chId);
  }, [activeChapter?.id, draftNoteMd]);

  const parsedNoteMap = useMemo(() => {
    const chId = activeChapter?.id ?? '';
    const map = new Map<string, ReturnType<typeof extractStructuredNoteSegments>>();
    if (!chId) return map;
    const walk = (nodes: Array<{ id: string; lineIdx: number; text: string; children: any[] }>) => {
      for (const n of nodes) {
        map.set(n.id, extractStructuredNoteSegments(chId, n.lineIdx, n.text));
        if (n.children.length > 0) walk(n.children);
      }
    };
    for (const seg of parsedNoteSegments) {
      if (seg.kind === 'outline') walk(seg.items);
      else if (seg.kind === 'paragraph') {
        const entry = extractStructuredNoteSegments(chId, seg.lineIdx, seg.text);
        map.set(entry.blockId, entry);
      }
    }
    return map;
  }, [activeChapter?.id, parsedNoteSegments, chapterHighlights]);

  const allClozeIds = useMemo(() => {
    const ids = new Set<string>(chapterHighlights.map((h) => h.id));
    for (const item of parsedNoteMap.values()) {
      for (const s of item.spans) ids.add(s.id);
    }
    return Array.from(ids);
  }, [chapterHighlights, parsedNoteMap]);

  const handleParagraphMouseUp = (blockId: string, fullText: string) => {
    if (reciteMode || editMode) return;
    const sel = window.getSelection();
    const raw = sel?.toString().trim() ?? '';
    if (raw.length < 2) {
      setPendingSelection(null);
      return;
    }
    const startOffset = fullText.indexOf(raw);
    if (startOffset < 0) return;
    setPendingSelection({
      blockId,
      text: raw,
      startOffset,
      endOffset: startOffset + raw.length,
      fullText,
    });
  };

  const renderBlock = (blk: RichBlock) => {
    if (blk.type === 'heading') {
      const sizes = { 1: 24, 2: 20, 3: 17, 4: 16 };
      if (editMode) {
        return (
          <div key={blk.id} className="group flex items-center gap-2 mt-6 mb-2 w-full max-w-full min-w-0" onClick={(e) => e.stopPropagation()}>
            <input
              type="text"
              value={blk.text}
              onChange={(e) =>
                handleUpdateBlock(blk.id, (b) => (b.type === 'heading' ? { ...b, text: e.target.value } : b))
              }
              className="flex-1 min-w-0 w-full bg-transparent border-0 outline-none font-semibold p-0"
              style={{ fontSize: `${sizes[blk.level]}px`, color: 'var(--ink-primary)', fontFamily: 'inherit' }}
            />
            <button
              type="button"
              onClick={() => handleDeleteBlock(blk.id)}
              aria-label="删除标题"
              className="shrink-0 opacity-0 group-hover:opacity-65 group-focus-within:opacity-65 hover:!opacity-100 focus-visible:opacity-100 transition-opacity bg-transparent border-0 cursor-pointer p-1"
              style={{ color: 'var(--ink-tertiary)' }}
            >
              <Trash size={15} />
            </button>
          </div>
        );
      }
      return (
        <h3
          key={blk.id}
          className="mt-8 mb-3 font-semibold leading-snug"
          style={{ fontSize: `${sizes[blk.level]}px`, color: 'var(--ink-primary)' }}
        >
          {blk.text}
        </h3>
      );
    }
    if (blk.type === 'paragraph') {
      if (editMode) {
        return (
          <div key={blk.id} className="group flex items-start gap-2 my-3 w-full max-w-full min-w-0" onClick={(e) => e.stopPropagation()}>
            <RichEditable
              id={blk.id}
              value={blk.text}
              editable
              autoFocus={autoFocusBlockId === blk.id}
              focusAtEnd={autoFocusAtEnd}
              focusRequest={focusRequest?.id === blk.id ? focusRequest : null}
              placeholder=""
              onCommit={(val) =>
                handleUpdateBlock(blk.id, (b) => (b.type === 'paragraph' ? { ...b, text: val } : b))
              }
              onKeyDown={(e, md) => handleParagraphKeyDown(e, blk.id, md)}
              onRegisterEditor={(ed) => {
                if (ed) {
                  activeOutlineEditorRef.current = ed;
                  paragraphEditorsRef.current.set(blk.id, ed);
                }
              }}
              onMouseUp={() => handleParagraphMouseUp(blk.id, blk.text)}
              className="flex-1 min-w-0"
              style={{
                lineHeight: 1.85,
              }}
            />
            <button
              type="button"
              onClick={() => handleDeleteBlock(blk.id)}
              aria-label="删除段落"
              className="shrink-0 opacity-0 group-hover:opacity-65 group-focus-within:opacity-65 hover:!opacity-100 focus-visible:opacity-100 transition-opacity bg-transparent border-0 cursor-pointer p-1 mt-1"
              style={{ color: 'var(--ink-tertiary)' }}
            >
              <Trash size={15} />
            </button>
          </div>
        );
      }
      return (
        <p
          key={blk.id}
          onMouseUp={() => handleParagraphMouseUp(blk.id, blk.text)}
          className="my-4"
          style={{ lineHeight: 1.88 }}
        >
          {renderHighlightedText(blk.id, blk.text)}
        </p>
      );
    }
    if (blk.type === 'list') {
      const Tag = blk.ordered ? 'ol' : 'ul';
      return (
        <Tag key={blk.id} className="my-4 pl-5 space-y-2" style={{ lineHeight: 1.8 }}>
          {blk.items.map((item, idx) => (
            <li key={`${blk.id}-${idx}`}>{item}</li>
          ))}
        </Tag>
      );
    }
    if (blk.type === 'outline') {
      if (noteViewStyle === 'mindmap' && viewMode === 'source') {
        return (
          <MindMapView
            key={`${blk.id}-mindmap`}
            rootTitle={activeChapter?.title ?? book.title}
            items={blk.items}
            highlights={chapterHighlights}
            reciteMode={reciteMode}
            locked={effectiveLocked}
            onToggleNodeHighlight={handleToggleNodeHighlight}
            onChangeItems={(nextItems) => {
              handleUpdateBlock(blk.id, (b) => (b.type === 'outline' ? { ...b, items: nextItems } : b));
              if (activeChapter) {
                const nextMd = serializeOutlineToMarkdown(nextItems, activeChapter.title);
                setDraftNoteMd(nextMd);
                scheduleChapterSave({
                  blocks: draftBlocksRef.current.map((b) =>
                    b.id === blk.id && b.type === 'outline' ? { ...b, items: nextItems } : b
                  ),
                  structuredNoteMd: nextMd,
                });
              }
            }}
            onSwitchToOutline={() => setNoteViewStyle('outline')}
          />
        );
      }
      return (
        <div key={blk.id} className="my-4 min-w-0 max-w-full" onClick={(e) => e.stopPropagation()}>
          {editMode && (
            <div className="flex items-center justify-end mb-1 min-w-0">
              <button
                type="button"
                onClick={() => handleRequestDeleteOutline(blk.id, blk.items)}
                aria-label="删除大纲"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-transparent border-0 cursor-pointer opacity-75 hover:opacity-100 shrink-0"
                style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}
              >
                <Trash size={15} />
                <span>删除大纲</span>
              </button>
            </div>
          )}
          <OutlineTreeBlock
            items={blk.items}
            rootTitle={activeChapter?.title ?? book.title}
            editable={editMode}
            initialEditingId={
              autoFocusOutlineNodeId && findOutlineNode(blk.items, autoFocusOutlineNodeId)
                ? autoFocusOutlineNodeId
                : undefined
            }
            expandSignal={expandSignal}
            collapseSignal={collapseSignal}
            onActiveEditorChange={(ed) => {
              if (ed) activeOutlineEditorRef.current = ed;
            }}
            onChangeItems={(nextItems) => {
              handleUpdateBlock(blk.id, (b) => (b.type === 'outline' ? { ...b, items: nextItems } : b));
              if (activeChapter) {
                const nextMd = serializeOutlineToMarkdown(nextItems, activeChapter.title);
                setDraftNoteMd(nextMd);
                scheduleChapterSave({
                  blocks: draftBlocksRef.current.map((b) =>
                    b.id === blk.id && b.type === 'outline' ? { ...b, items: nextItems } : b
                  ),
                  structuredNoteMd: nextMd,
                });
              }
            }}
            onOpenMindMap={() => setNoteViewStyle('mindmap')}
            renderText={renderHighlightedText}
            onMouseUpText={handleParagraphMouseUp}
          />
        </div>
      );
    }
    if (blk.type === 'table') {
      return (
        <div key={blk.id} className="my-6" onClick={(e) => e.stopPropagation()}>
          <div className="overflow-x-auto no-scrollbar">
            <table
              className="w-full border-collapse"
              style={{
                fontSize: '14px',
                borderTop: '1px solid var(--ink-tertiary)',
                borderBottom: '1px solid var(--ink-tertiary)',
              }}
            >
              <thead>
                <tr>
                  {blk.headers.map((h, ci) => (
                    <th
                      key={ci}
                      className="min-w-[88px] sm:min-w-[110px] align-top px-3 py-2 text-left font-semibold whitespace-pre-wrap break-words"
                      style={{ borderBottom: '0.5px solid var(--hairline)', color: 'var(--ink-primary)' }}
                    >
                      {editMode ? (
                        <AutoSizeTableTextarea
                          value={h}
                          ariaLabel={`表头第 ${ci + 1} 列`}
                          onChange={(val) => {
                            handleUpdateBlock(blk.id, (b) =>
                              b.type === 'table'
                                ? { ...b, headers: b.headers.map((old, i) => (i === ci ? val : old)) }
                                : b
                            );
                          }}
                          className="font-semibold"
                          style={{ color: 'var(--ink-primary)', fontSize: '14px', fontFamily: 'inherit' }}
                        />
                      ) : (
                        h
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {blk.rows.map((row, ri) => (
                  <tr key={ri} style={{ borderTop: ri === 0 ? 'none' : '0.5px solid var(--hairline)' }}>
                    {row.map((cell, ci) => {
                      const key = `${blk.id}:${ri}:${ci}`;
                      const cellMasked = reciteMode && !maskedCells.has(key);
                      return (
                        <td
                          key={ci}
                          onClick={(e) => {
                            if (!reciteMode) return;
                            e.stopPropagation();
                            setMaskedCells((prev) => {
                              const next = new Set(prev);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              return next;
                            });
                          }}
                          className={`min-w-[88px] sm:min-w-[110px] align-top px-3 py-2 whitespace-pre-wrap break-words transition-colors duration-180 ${reciteMode ? 'cursor-pointer' : ''}`}
                          style={{
                            color: cellMasked ? 'transparent' : 'var(--ink-primary)',
                            background: cellMasked ? 'var(--cloze-bg)' : 'transparent',
                          }}
                        >
                          {editMode ? (
                            <AutoSizeTableTextarea
                              value={cell}
                              ariaLabel={`第 ${ri + 1} 行第 ${ci + 1} 列`}
                              onChange={(val) => {
                                handleUpdateBlock(blk.id, (b) =>
                                  b.type === 'table'
                                    ? {
                                        ...b,
                                        rows: b.rows.map((r, rIdx) =>
                                          rIdx === ri ? r.map((c, cIdx) => (cIdx === ci ? val : c)) : r
                                        ),
                                      }
                                    : b
                                );
                              }}
                              style={{ color: 'var(--ink-primary)', fontSize: '14px', fontFamily: 'inherit' }}
                            />
                          ) : (
                            cell
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {editMode && (
            <div className="flex items-center gap-3 mt-1.5" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
              <button
                type="button"
                onClick={() =>
                  handleUpdateBlock(blk.id, (b) =>
                    b.type === 'table'
                      ? { ...b, rows: [...b.rows, b.headers.map(() => '')] }
                      : b
                  )
                }
                className="inline-flex items-center gap-0.5 bg-transparent border-0 cursor-pointer p-0"
                style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
              >
                <Plus size={12} />
                <span>行</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  handleUpdateBlock(blk.id, (b) =>
                    b.type === 'table'
                      ? {
                          ...b,
                          headers: [...b.headers, `列 ${b.headers.length + 1}`],
                          rows: b.rows.map((r) => [...r, '']),
                        }
                      : b
                  )
                }
                className="inline-flex items-center gap-0.5 bg-transparent border-0 cursor-pointer p-0"
                style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
              >
                <Plus size={12} />
                <span>列</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteBlock(blk.id)}
                className="inline-flex items-center gap-0.5 bg-transparent border-0 cursor-pointer p-0 ml-auto"
                style={{ fontSize: '13px', color: 'var(--danger)' }}
              >
                <Trash size={12} />
                <span>删除表格</span>
              </button>
            </div>
          )}
        </div>
      );
    }
    if (blk.type === 'math') return <MathBlock key={blk.id} latex={blk.latex} />;
    if (blk.type === 'image') return <EmbeddedImageBlock key={blk.id} blobId={blk.blobId} alt={blk.alt} reciteMode={reciteMode} />;
    return null;
  };

  const renderStructuredNote = (md: string) => {
    if (!md.trim()) {
      return (
        <div className="py-16 text-center space-y-3">
          <p className="m-0 mb-2" style={{ fontSize: '15px', color: 'var(--ink-secondary)' }}>
            本节还没有生成整理笔记
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              disabled={ruleBusy}
              onClick={async () => {
                if (!activeChapter) return;
                setRuleBusy(true);
                try {
                  const res = await onRunRuleHighlight(activeChapter, settings.highlightDensity);
                  if (res && typeof res.addedCount === 'number') {
                    setAiNotice(`已完成本地规则整理：新增 ${res.addedCount} 条重点`);
                  }
                } finally {
                  setRuleBusy(false);
                }
              }}
              className="h-10 px-5 rounded-full border-0 cursor-pointer font-medium disabled:opacity-50"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '14px' }}
            >
              {ruleBusy ? '整理中…' : '立即用本地规则生成'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!activeChapter) return;
                const firstNode: OutlineNode = { id: createOutlineNodeId(), text: '', children: [] };
                handleUpdateOutlineNotes([firstNode]);
                if (settings.editorLocked) onUpdateSettings({ editorLocked: false });
                setNoteViewStyle('outline');
              }}
              className="h-10 px-5 rounded-full border-0 cursor-pointer font-medium"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '14px' }}
            >
              从 0 新建大纲笔记
            </button>
          </div>
        </div>
      );
    }

    if (noteViewStyle === 'mindmap') {
      return (
        <MindMapView
          rootTitle={activeChapter?.title ?? book.title}
          items={editableOutlineNodes}
          highlights={chapterHighlights}
          reciteMode={reciteMode}
          locked={effectiveLocked}
          onToggleNodeHighlight={handleToggleNodeHighlight}
          onChangeItems={handleUpdateOutlineNotes}
          onSwitchToOutline={() => setNoteViewStyle('outline')}
        />
      );
    }

    const renderNoteSpans = (entry: {
      blockId: string;
      cleanText: string;
      spans: Array<{ id: string; start: number; end: number; removable: boolean; source?: Highlight['source'] }>;
    }): React.ReactNode => {
      if (entry.spans.length === 0) return renderRichInlineTokens(entry.cleanText, entry.blockId, richInlineOpts);
      const nodes: React.ReactNode[] = [];
      let cursor = 0;
      for (const s of entry.spans) {
        if (s.start < cursor) continue;
        if (s.start > cursor) {
          nodes.push(renderRichInlineTokens(entry.cleanText.slice(cursor, s.start), `${entry.blockId}-p-${cursor}`, richInlineOpts));
        }
        nodes.push(renderHighlightButton(s.id, entry.cleanText.slice(s.start, s.end), s.removable, s.source));
        cursor = s.end;
      }
      if (cursor < entry.cleanText.length) {
        nodes.push(renderRichInlineTokens(entry.cleanText.slice(cursor), `${entry.blockId}-tail`, richInlineOpts));
      }
      return nodes;
    };

    const singleNoteToolbar = (
      <div
        className="flex items-center justify-between gap-2 pb-2.5 mb-3"
        style={{ borderBottom: '0.5px solid var(--hairline)', fontSize: '13px', color: 'var(--ink-secondary)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <span>{editMode ? '单击文字即可直接编辑' : '已锁定（只读 / 背诵模式）'}</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setNoteViewStyle('mindmap')}
            className="inline-flex items-center gap-1 bg-transparent border-0 cursor-pointer p-0"
            style={{ fontSize: '13px', color: 'var(--accent)', fontWeight: 500 }}
          >
            <TreeStructure size={14} />
            <span>思维导图</span>
          </button>
          <button
            type="button"
            onClick={() => setExpandSignal((n) => n + 1)}
            className="bg-transparent border-0 cursor-pointer p-0"
            style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
          >
            展开全部
          </button>
          <button
            type="button"
            onClick={() => setCollapseSignal((n) => n + 1)}
            className="bg-transparent border-0 cursor-pointer p-0"
            style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
          >
            收起深层
          </button>
        </div>
      </div>
    );

    if (editMode) {
      const chunks = splitMarkdownNoteWithTables(draftNoteMd);
      const hasTables = chunks.some((c) => c.kind === 'table');

      if (!hasTables) {
        return (
          <div>
            {singleNoteToolbar}
            <OutlineTreeBlock
              items={editableOutlineNodes}
              rootTitle={activeChapter?.title ?? book.title}
              editable
              hideUtilityBar
              initialEditingId={
                autoFocusOutlineNodeId && findOutlineNode(editableOutlineNodes, autoFocusOutlineNodeId)
                  ? autoFocusOutlineNodeId
                  : undefined
              }
              expandSignal={expandSignal}
              collapseSignal={collapseSignal}
              onActiveEditorChange={(ed) => {
                if (ed) activeOutlineEditorRef.current = ed;
              }}
              onChangeItems={handleUpdateOutlineNotes}
              onOpenMindMap={() => setNoteViewStyle('mindmap')}
              renderText={(nodeId, text) => {
                const entry = parsedNoteMap.get(nodeId);
                return entry ? renderNoteSpans(entry) : renderRichInlineTokens(text, nodeId, richInlineOpts);
              }}
              onMouseUpText={(nodeId, text) => {
                const entry = parsedNoteMap.get(nodeId);
                handleParagraphMouseUp(nodeId, entry ? entry.cleanText : text);
              }}
            />
          </div>
        );
      }

      const serializeChunks = (nextChunks: typeof chunks) =>
        nextChunks
          .map((c) => {
            if (c.kind === 'outline') return c.markdown;
            const head = `| ${c.headers.join(' | ')} |`;
            const sep = `| ${c.headers.map(() => '---').join(' | ')} |`;
            const body = c.rows.map((r) => `| ${r.join(' | ')} |`);
            return [head, sep, ...body].join('\n');
          })
          .join('\n\n');

      return (
        <div className="space-y-4">
          {singleNoteToolbar}
          {chunks.map((chunk, ci) => {
            if (chunk.kind === 'table') {
              return (
                <div key={`ntbl-${ci}`} className="overflow-x-auto my-3" onClick={(e) => e.stopPropagation()}>
                  <table
                    className="w-full border-collapse"
                    style={{
                      fontSize: '14px',
                      borderTop: '1px solid var(--ink-tertiary)',
                      borderBottom: '1px solid var(--ink-tertiary)',
                    }}
                  >
                    <thead>
                      <tr>
                        {chunk.headers.map((h, hi) => (
                          <th
                            key={hi}
                            className="px-3 py-2 text-left font-semibold whitespace-nowrap"
                            style={{ borderBottom: '0.5px solid var(--hairline)', color: 'var(--ink-primary)' }}
                          >
                            {renderRichInlineTokens(h, `ntbl-${ci}-h-${hi}`, richInlineOpts)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {chunk.rows.map((row, ri) => (
                        <tr key={ri} style={{ borderTop: ri === 0 ? 'none' : '0.5px solid var(--hairline)' }}>
                          {row.map((cell, cli) => (
                            <td key={cli} className="px-3 py-2" style={{ color: 'var(--ink-primary)' }}>
                              {renderRichInlineTokens(cell, `ntbl-${ci}-r-${ri}-${cli}`, richInlineOpts)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }

            const chunkNodes = extractEditableOutlineFromMarkdown(chunk.markdown, `${activeChapter?.id ?? ''}-c${ci}`);
            return (
              <OutlineTreeBlock
                key={`nout-${ci}`}
                items={chunkNodes}
                rootTitle={activeChapter?.title ?? book.title}
                editable
                hideUtilityBar
                initialEditingId={
                  autoFocusOutlineNodeId && findOutlineNode(chunkNodes, autoFocusOutlineNodeId)
                    ? autoFocusOutlineNodeId
                    : undefined
                }
                expandSignal={expandSignal}
                collapseSignal={collapseSignal}
                onActiveEditorChange={(ed) => {
                  if (ed) activeOutlineEditorRef.current = ed;
                }}
                onChangeItems={(nextNodes) => {
                  if (!activeChapter) return;
                  const nextMdChunk = serializeOutlineToMarkdown(nextNodes, '');
                  const updated = chunks.map((c, idx) =>
                    idx === ci ? { kind: 'outline' as const, markdown: nextMdChunk } : c
                  );
                  const fullMd = serializeChunks(updated);
                  setDraftNoteMd(fullMd);
                  scheduleChapterSave({ structuredNoteMd: fullMd });
                }}
                onOpenMindMap={() => setNoteViewStyle('mindmap')}
                renderText={(nodeId, text) => renderRichInlineTokens(text, nodeId, richInlineOpts)}
                onMouseUpText={(nodeId, text) => handleParagraphMouseUp(nodeId, text)}
              />
            );
          })}
        </div>
      );
    }

    let skippedDuplicateTitle = false;
    const activeTitleNorm = (activeChapter?.title ?? '').trim();

    return (
      <div className="space-y-3" style={{ lineHeight: 1.85 }}>
        {singleNoteToolbar}
        {parsedNoteSegments.map((seg, i) => {
          if (seg.kind === 'heading') {
            if (seg.level === 2) {
              if (viewMode === 'split' && !skippedDuplicateTitle && seg.text === activeTitleNorm) {
                skippedDuplicateTitle = true;
                return null;
              }
              return (
                <h3 key={`h-${seg.lineIdx}-${i}`} className="mt-2 mb-3 font-semibold" style={{ fontSize: '20px' }}>
                  {seg.text}
                </h3>
              );
            }
            return (
              <h4 key={`h-${seg.lineIdx}-${i}`} className="mt-5 mb-1.5 font-semibold" style={{ fontSize: seg.level === 3 ? '17px' : '15px' }}>
                {seg.text}
              </h4>
            );
          }

          if (seg.kind === 'callout') {
            return (
              <div
                key={`co-${seg.lineIdx}-${i}`}
                className="mt-4 px-3.5 py-2 rounded-r-lg font-medium"
                style={{
                  borderLeft: '2.5px solid var(--accent)',
                  background: 'var(--bg-subtle)',
                  fontSize: '14px',
                  color: 'var(--ink-primary)',
                }}
              >
                {seg.title}
              </div>
            );
          }

          if (seg.kind === 'blockquote') {
            const cleanQuote = seg.text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => alias ?? target);
            return (
              <blockquote
                key={`bq-${seg.lineIdx}-${i}`}
                className="m-0 pl-3.5 py-1"
                style={{
                  borderLeft: '2px solid var(--hairline)',
                  color: 'var(--ink-secondary)',
                  fontSize: '15px',
                }}
              >
                {cleanQuote}
              </blockquote>
            );
          }

          if (seg.kind === 'outline') {
            return (
              <OutlineTreeBlock
                key={`ol-${activeChapter?.id ?? ''}-${seg.lineIdx}`}
                items={seg.items}
                rootTitle={activeChapter?.title ?? book.title}
                hideUtilityBar
                expandSignal={expandSignal}
                collapseSignal={collapseSignal}
                onOpenMindMap={() => setNoteViewStyle('mindmap')}
                renderText={(nodeId, text) => {
                  const entry = parsedNoteMap.get(nodeId);
                  return entry ? renderNoteSpans(entry) : renderRichInlineTokens(text, nodeId, richInlineOpts);
                }}
                onMouseUpText={(nodeId, text) => {
                  const entry = parsedNoteMap.get(nodeId);
                  handleParagraphMouseUp(nodeId, entry ? entry.cleanText : text);
                }}
              />
            );
          }

          const entry = parsedNoteMap.get(`note-${activeChapter?.id ?? ''}-${seg.lineIdx}`);
          if (!entry) return null;
          return (
            <p
              key={`p-${seg.lineIdx}-${i}`}
              className="my-2"
              onMouseUp={() => handleParagraphMouseUp(entry.blockId, entry.cleanText)}
            >
              {renderNoteSpans(entry)}
            </p>
          );
        })}
      </div>
    );
  };

  return (
    <div
      className={`h-[100dvh] w-full flex overflow-hidden relative ${isClosing ? 'animate-book-close' : 'animate-book-open'}`}
      style={{ background: 'var(--bg-canvas)' }}
    >
      {/* Same-level left Knowledge Sidebar (pushes the reader column smoothly) */}
      <KnowledgeSidebar
        open={sidebarOpen}
        books={libraryBooks}
        allChapters={libraryChapters}
        activeBookId={book.id}
        activeChapterId={activeChapter?.id}
        onClose={() => setSidebarOpen(false)}
        onSelectChapter={(chId) => handleSelectChapter(chId)}
        onJumpToBook={onJumpToBook}
      />

      {/* Right reader column: header/toolbar + scrollable main + pinned bottom pill */}
      <div className="flex-1 min-w-0 h-full flex flex-col relative overflow-hidden">
      {/* Pinned top reader bar & collapsible formatting toolbar */}
      <header
        className={`shrink-0 z-20 flex flex-col px-4 pt-safe pb-2 transition-all duration-250 ${
          chromeVisible ? 'opacity-100' : 'h-0 py-0 overflow-hidden opacity-0 border-0'
        }`}
        style={{
          background: 'var(--bg-canvas)',
          borderBottom: chromeVisible ? '1px solid var(--hairline)' : 'none',
        }}
      >
        <div className="flex items-center justify-between gap-2 pb-1.5">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={handleCloseReader}
            aria-label="返回书架"
            className="w-9 h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer shrink-0"
            style={{ color: 'var(--ink-primary)' }}
          >
            <CaretLeft size={22} />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="打开知识库侧边栏"
            title="知识库与全局搜索"
            className="w-8 h-8 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer shrink-0"
            style={{ color: sidebarOpen ? 'var(--accent)' : 'var(--ink-secondary)' }}
          >
            <SidebarSimple size={19} weight={sidebarOpen ? 'fill' : 'regular'} />
          </button>
        </div>

        {/* Source / Structured Note physical sliding segmented control */}
        <SegmentedControl
          ariaLabel="阅读视图模式"
          value={viewMode}
          onChange={handleChangeViewMode}
          options={[
            { id: 'source', label: '原文' },
            { id: 'note', label: '整理笔记' },
            { id: 'split', label: '双栏', hideBelowLg: true },
          ]}
        />

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {editMode && noteViewStyle !== 'mindmap' && (
            <button
              type="button"
              onClick={() => setToolbarCollapsed((v) => !v)}
              aria-label={toolbarCollapsed ? '展开工具栏' : '收起工具栏'}
              title={toolbarCollapsed ? '展开格式工具栏 (Ctrl+/)' : '收起格式工具栏 (Ctrl+/)'}
              className="w-8 h-8 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
              style={{ color: toolbarCollapsed ? 'var(--ink-tertiary)' : 'var(--accent)' }}
            >
              {toolbarCollapsed ? <CaretDown size={16} /> : <CaretUp size={16} />}
            </button>
          )}
          <button
            type="button"
            onClick={() => onUpdateSettings({ editorLocked: !isLockedSetting })}
            aria-label={isLockedSetting ? '解锁编辑' : '锁定防误触'}
            title={isLockedSetting ? '已锁定，点击解锁编辑 (Ctrl+L)' : '点击锁定防误触 (Ctrl+L)'}
            className="w-8 h-8 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
            style={{ color: effectiveLocked ? 'var(--accent)' : 'var(--ink-secondary)' }}
          >
            {effectiveLocked ? <Lock size={17} weight="fill" /> : <LockOpen size={17} />}
          </button>
          {book.primaryFormat === 'pdf' && book.sourceBlobIds[0] && (
            <button
              type="button"
              onClick={() => setPdfOpen(true)}
              aria-label="对照原页"
              title="对照原页"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <FilePdf size={19} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setTypoOpen(true)}
            aria-label="字体与排版"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <TextAa size={19} />
          </button>
          <button
            type="button"
            onClick={() => setTocOpen(true)}
            aria-label="目录"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <List size={19} />
          </button>
        </div>
        </div>
        <FormattingToolbar
          visible={editMode && !toolbarCollapsed && noteViewStyle !== 'mindmap'}
          onAction={handleFormatAction}
          activeFormats={activeFormats}
        />
      </header>

      {/* Main distraction-free scrollable reading surface (STRICT: font-size has zero transition) */}
      <main
        ref={mainScrollRef}
        onClick={() => {
          const sel = window.getSelection()?.toString().trim();
          if (!sel) setChromeVisible((v) => !v);
        }}
        className={`reader-prose flex-1 w-full overflow-y-auto overflow-x-clip px-4 sm:px-6 pt-5 pb-32 ${
          settings.readerFontFamily === 'serif' ? 'font-serif-editorial' : ''
        }`}
        style={
          {
            fontSize: `${settings.readerFontSize}px`,
            '--reader-font-size': `${settings.readerFontSize}px`,
            color: 'var(--ink-primary)',
          } as React.CSSProperties
        }
      >
        <div
          className={`mx-auto w-full ${
            viewMode === 'split' || noteViewStyle === 'mindmap' ? 'max-w-[1160px]' : 'max-w-[700px]'
          }`}
        >
        {activeChapter && (
          <div
            key={`${book.id}-${activeChapter.id}-${viewMode}`}
            className={`${paneDir === 'right' ? 'animate-pane-slide-right' : 'animate-pane-slide-left'} ${
              viewMode === 'split' ? 'grid grid-cols-1 lg:grid-cols-2 gap-10' : 'w-full min-w-0'
            }`}
          >
            {(viewMode === 'source' || viewMode === 'split') && (
              <article className="min-w-0 w-full max-w-full overflow-x-clip">
                {editMode ? (
                  <input
                    type="text"
                    value={activeChapter.title}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => scheduleChapterSave({ title: e.target.value })}
                    className="w-full min-w-0 max-w-full mt-2 mb-6 font-bold leading-snug bg-transparent border-0 outline-none p-0"
                    style={{ fontSize: '24px', color: 'var(--ink-primary)', fontFamily: 'inherit' }}
                  />
                ) : (
                  <h1 className="mt-2 mb-6 font-bold leading-snug" style={{ fontSize: '24px' }}>
                    {activeChapter.title}
                  </h1>
                )}
                {draftBlocks.map(renderBlock)}
              </article>
            )}

            {(viewMode === 'note' || viewMode === 'split') && (
              <aside
                className="min-w-0"
                style={viewMode === 'split' ? { borderLeft: '0.5px solid var(--hairline)', paddingLeft: '32px' } : undefined}
              >
                {viewMode === 'split' && (
                  <h2 className="mt-2 mb-6 font-bold leading-snug" style={{ fontSize: '24px', color: 'var(--ink-primary)' }}>
                    {activeChapter.title}
                  </h2>
                )}
                {renderStructuredNote(draftNoteMd)}
              </aside>
            )}
          </div>
        )}
        </div>
      </main>

      {/* Text selection floating highlight toolbar */}
      {pendingSelection && activeChapter && (
        <div
          className="liquid-glass animate-pop-in absolute left-1/2 -translate-x-1/2 bottom-24 z-40 flex items-center gap-1 p-1.5 rounded-full"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          <button
            type="button"
            onClick={() => {
              onAddManualHighlight(
                activeChapter.id,
                pendingSelection.blockId,
                pendingSelection.text,
                pendingSelection.startOffset,
                pendingSelection.endOffset
              );
              window.getSelection()?.removeAllRanges();
              setPendingSelection(null);
            }}
            className="flex items-center gap-1.5 px-3.5 h-9 rounded-full border-0 cursor-pointer font-medium"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '13px' }}
          >
            <HighlighterCircle size={17} />
            <span>设为重点</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const extracted = extractSentenceAroundSelection(
                pendingSelection.fullText,
                pendingSelection.startOffset,
                pendingSelection.endOffset
              );
              void Promise.resolve(
                onCreateFlashcardFromText(
                  activeChapter.id,
                  extracted.front,
                  extracted.back,
                  extracted.sourceExcerpt
                )
              ).then((created) => {
                if (created) setLastCreatedCard(created);
                showWikiToast('已生成挖空闪卡', created ?? null);
              });
              window.getSelection()?.removeAllRanges();
              setPendingSelection(null);
            }}
            className="flex items-center gap-1.5 px-3.5 h-9 rounded-full border-0 bg-transparent cursor-pointer"
            style={{ color: 'var(--ink-primary)', fontSize: '13px' }}
          >
            <Cards size={17} />
            <span>生成闪卡</span>
          </button>
        </div>
      )}

      {/* Pinned bottom reader control pill (stays docked to right column viewport bottom) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-20 flex items-center justify-center px-4 pb-safe pointer-events-none transition-transform duration-250 ${
          chromeVisible ? 'translate-y-0' : 'translate-y-24'
        }`}
        style={{ paddingBottom: 'max(18px, env(safe-area-inset-bottom))' }}
      >
        <div
          className="liquid-glass pointer-events-auto flex items-center gap-1.5 h-13 px-2 rounded-full"
          style={{ fontFamily: 'var(--font-sans)' }}
        >
          <button
            type="button"
            onClick={() => {
              setReciteMode((m) => !m);
              setRevealedIds(new Set());
              setMaskedCells(new Set());
            }}
            className="flex items-center gap-1.5 px-4 h-10 rounded-full border-0 cursor-pointer font-medium"
            style={{
              background: reciteMode ? 'var(--accent)' : 'transparent',
              color: reciteMode ? 'var(--accent-ink)' : 'var(--ink-primary)',
              fontSize: '14px',
            }}
          >
            {reciteMode ? <EyeSlash size={18} /> : <Eye size={18} />}
            <span>{reciteMode ? '退出通背' : '遮挡背诵'}</span>
          </button>

          {reciteMode && (
            <>
              <span
                className="px-2 tabular-nums animate-pop-in"
                style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                title="本次通背有效计时"
              >
                {String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:{String(elapsedSec % 60).padStart(2, '0')}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (revealedIds.size >= allClozeIds.length) {
                    setRevealedIds(new Set());
                    setMaskedCells(new Set());
                  } else {
                    setRevealedIds(new Set(allClozeIds));
                  }
                }}
                className="px-3 h-10 rounded-full border-0 bg-transparent cursor-pointer"
                style={{ color: 'var(--ink-secondary)', fontSize: '13px' }}
              >
                {revealedIds.size >= allClozeIds.length ? '全部遮住' : '全部显示'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setNoteViewStyle((v) => (v === 'mindmap' ? 'outline' : 'mindmap'))}
            className="flex items-center gap-1.5 px-3.5 h-10 rounded-full border-0 cursor-pointer"
            style={{
              background: noteViewStyle === 'mindmap' ? 'var(--accent-soft)' : 'transparent',
              color: noteViewStyle === 'mindmap' ? 'var(--accent)' : 'var(--ink-primary)',
              fontSize: '14px',
              fontWeight: 500,
            }}
          >
            <TreeStructure size={17} weight={noteViewStyle === 'mindmap' ? 'fill' : 'regular'} />
            <span>导图</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setAiNotice('');
              setAiSheetOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 h-10 rounded-full border-0 bg-transparent cursor-pointer"
            style={{ color: 'var(--ink-primary)', fontSize: '14px', fontWeight: 500 }}
          >
            <SlidersHorizontal size={18} weight="regular" />
            <span>整理重点</span>
          </button>
        </div>
      </div>

      {/* TOC Bottom Sheet (with rename / reorder / delete / create / depth-2 split) */}
      <BottomSheet open={tocOpen} onClose={() => { setTocOpen(false); setEditingChapterId(null); }} title="目录">
        <div className="space-y-0.5">
          {sortedChapters.map((ch, idx) => {
            const active = ch.id === activeChapter?.id;
            const isRenaming = editingChapterId === ch.id;
            return (
              <div
                key={ch.id}
                className="flex items-center gap-2 px-2 py-2.5"
                style={{ borderBottom: '0.5px solid var(--hairline)' }}
              >
                {isRenaming ? (
                  <input
                    autoFocus
                    type="text"
                    value={editingChapterTitle}
                    onChange={(e) => setEditingChapterTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && editingChapterTitle.trim() && onUpdateChapter) {
                        void onUpdateChapter({ ...ch, title: editingChapterTitle.trim() });
                        setEditingChapterId(null);
                      } else if (e.key === 'Escape') {
                        setEditingChapterId(null);
                      }
                    }}
                    onBlur={() => {
                      if (editingChapterTitle.trim() && onUpdateChapter && editingChapterTitle.trim() !== ch.title) {
                        void onUpdateChapter({ ...ch, title: editingChapterTitle.trim() });
                      }
                      setEditingChapterId(null);
                    }}
                    className="flex-1 bg-transparent border-0 outline-none px-1"
                    style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectChapter(ch.id);
                      setTocOpen(false);
                    }}
                    className="flex-1 min-w-0 flex items-center gap-2 px-1 py-1 bg-transparent border-0 text-left cursor-pointer"
                    style={{
                      color: active ? 'var(--accent)' : 'var(--ink-primary)',
                      fontSize: '15px',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    <span className="truncate">{ch.title}</span>
                    {active && <Check size={16} className="shrink-0" />}
                  </button>
                )}

                <div className="flex items-center gap-0.5 shrink-0">
                  {onMoveChapter && idx > 0 && (
                    <button
                      type="button"
                      onClick={() => void onMoveChapter(ch.id, 'up')}
                      aria-label="上移章节"
                      className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--ink-tertiary)' }}
                    >
                      <CaretUp size={15} />
                    </button>
                  )}
                  {onMoveChapter && idx < sortedChapters.length - 1 && (
                    <button
                      type="button"
                      onClick={() => void onMoveChapter(ch.id, 'down')}
                      aria-label="下移章节"
                      className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--ink-tertiary)' }}
                    >
                      <CaretDown size={15} />
                    </button>
                  )}
                  {onUpdateChapter && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingChapterId(ch.id);
                        setEditingChapterTitle(ch.title);
                      }}
                      aria-label="重命名章节"
                      className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--ink-tertiary)' }}
                    >
                      <PencilSimple size={15} />
                    </button>
                  )}
                  {onDeleteChapter && sortedChapters.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`删除章节「${ch.title}」？`)) return;
                        void Promise.resolve(onDeleteChapter(ch.id)).then(() => {
                          if (active) {
                            const fallback = sortedChapters.find((c) => c.id !== ch.id);
                            if (fallback) setChapterId(fallback.id);
                          }
                        });
                      }}
                      aria-label="删除章节"
                      className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center"
                      style={{ color: 'var(--danger)' }}
                    >
                      <Trash size={15} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 space-y-2">
          {canSplitByDepth2 && onSplitChaptersByDepth2 && (
            <button
              type="button"
              disabled={splittingChapters}
              onClick={async () => {
                if (!window.confirm('将当前大纲按第 2 层拆分为独立子章节？现有重点会自动迁移到对应子章节。')) return;
                setSplittingChapters(true);
                try {
                  const count = await onSplitChaptersByDepth2(book.id);
                  if (count > 0) setTocOpen(false);
                } finally {
                  setSplittingChapters(false);
                }
              }}
              className="w-full h-10 rounded-xl border-0 cursor-pointer font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: '13px' }}
            >
              <TreeStructure size={15} />
              <span>{splittingChapters ? '正在拆分…' : '按第 2 层拆分为子章节'}</span>
            </button>
          )}

          {onCreateChapter && (
            <button
              type="button"
              onClick={async () => {
                const newChId = await onCreateChapter(book.id, `第 ${sortedChapters.length + 1} 节`);
                setChapterId(newChId);
                if (settings.editorLocked) onUpdateSettings({ editorLocked: false });
                setTocOpen(false);
              }}
              className="w-full h-11 rounded-xl border-0 cursor-pointer font-medium flex items-center justify-center gap-1.5"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '14px' }}
            >
              <Plus size={16} />
              <span>新建空白大纲章节</span>
            </button>
          )}
        </div>
      </BottomSheet>

      {/* Typography Bottom Sheet */}
      <BottomSheet open={typoOpen} onClose={() => setTypoOpen(false)} title="阅读排版">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <span style={{ fontSize: '15px' }}>正文字体</span>
            <SegmentedControl
              ariaLabel="正文字体"
              value={settings.readerFontFamily}
              onChange={(val) => onUpdateSettings({ readerFontFamily: val })}
              options={[
                { id: 'serif', label: '衬线宋体' },
                { id: 'sans', label: '无衬线黑体' },
              ]}
            />
          </div>
          <div className="flex items-center justify-between gap-4">
            <span style={{ fontSize: '15px' }}>字号</span>
            <input
              type="range"
              min={15}
              max={24}
              value={settings.readerFontSize}
              onChange={(e) => onUpdateSettings({ readerFontSize: Number(e.target.value) })}
              className="flex-1 accent-[var(--accent)]"
            />
            <span className="tabular-nums w-11 text-right" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
              {settings.readerFontSize}px
            </span>
          </div>
        </div>
      </BottomSheet>

      {/* AI Skill + Offline Rule Organizer Bottom Sheet */}
      <BottomSheet open={aiSheetOpen} onClose={() => setAiSheetOpen(false)} title="整理笔记与划重点">
        <div className="space-y-5">
          {/* Highlight source filter & batch cleanup (import / rule / ai / manual) */}
          <div className="pb-4" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
            <div className="font-medium mb-2.5" style={{ fontSize: '15px' }}>
              重点来源筛选与管理
            </div>
            <div className="flex flex-wrap gap-2">
              {([
                ['import', '幕布/导入', 'var(--hl-import-line)'],
                ['rule', '规则', 'var(--hl-rule-line)'],
                ['ai', 'AI', 'var(--hl-ai-line)'],
                ['manual', '手划', 'var(--highlight-line)'],
              ] as const).map(([key, label, dotColor]) => {
                const active = sourceFilter[key];
                const count = sourceCounts[key];
                return (
                  <div key={key} className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setSourceFilter((prev) => ({ ...prev, [key]: !prev[key] }))
                      }
                      className="h-8 px-3 rounded-full border-0 cursor-pointer flex items-center gap-1.5 tabular-nums"
                      style={{
                        fontSize: '13px',
                        background: active ? 'var(--bg-subtle)' : 'transparent',
                        color: active ? 'var(--ink-primary)' : 'var(--ink-tertiary)',
                        outline: '0.5px solid var(--hairline)',
                      }}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: active ? dotColor : 'var(--ink-tertiary)', opacity: active ? 1 : 0.35 }}
                      />
                      <span>{label}</span>
                      <span>{count}</span>
                    </button>
                    {onClearHighlightsBySource && activeChapter && count > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`清空本节全部 ${count} 条「${label}」重点？`)) return;
                          void onClearHighlightsBySource(activeChapter.id, key);
                        }}
                        aria-label={`清空${label}重点`}
                        className="bg-transparent border-0 p-1 cursor-pointer"
                        style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}
                        title={`清空${label}重点`}
                      >
                        <Trash size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Zero-API deterministic option */}
          <div className="pb-4" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
            <div className="font-medium mb-2" style={{ fontSize: '16px' }}>
              本地固定规则（离线零消耗）
            </div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <span style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>划重点密度</span>
              <div className="flex gap-1.5">
                {([['low', '精简'], ['medium', '适中'], ['high', '详尽']] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onUpdateSettings({ highlightDensity: val })}
                    className="px-3.5 h-8 rounded-full border-0 cursor-pointer"
                    style={{
                      fontSize: '13px',
                      background: settings.highlightDensity === val ? 'var(--accent)' : 'var(--bg-subtle)',
                      color: settings.highlightDensity === val ? 'var(--accent-ink)' : 'var(--ink-secondary)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              disabled={ruleBusy}
              onClick={async () => {
                if (!activeChapter) return;
                setRuleBusy(true);
                try {
                  const res = await onRunRuleHighlight(activeChapter, settings.highlightDensity);
                  const label = settings.highlightDensity === 'low' ? '精简' : settings.highlightDensity === 'high' ? '详尽' : '适中';
                  const added = res && typeof res.addedCount === 'number' ? res.addedCount : null;
                  setAiNotice(
                    added !== null
                      ? `已按「${label}」重新划重点：新增 ${added} 条`
                      : `已按「${label}」完成本地规则整理与划重点`
                  );
                } finally {
                  setRuleBusy(false);
                }
              }}
              className="w-full h-11 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-50"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '15px' }}
            >
              {ruleBusy ? '正在重新划重点…' : '重新运行本节本地划重点'}
            </button>
          </div>

          {/* High-hit-rate AI Skill pipeline */}
          <div className="space-y-3.5">
            <div className="font-medium" style={{ fontSize: '16px' }}>
              AI 技能包智能整理
            </div>

            <div className="flex items-center justify-between gap-3">
              <span style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>选择技能包</span>
              <select
                value={selectedSkillId}
                onChange={(e) => setSelectedSkillId(e.target.value)}
                className="h-9 px-3 rounded-lg text-[14px] outline-none"
                style={{ background: 'var(--bg-surface)', border: '0.5px solid var(--hairline)', color: 'var(--ink-primary)', maxWidth: '220px' }}
              >
                {skills.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>处理范围</span>
                <div className="flex gap-1.5">
                  {([
                    ['chapter', '仅当前章'],
                    ['selected', '自选章节'],
                    ['book', `整本书 (${sortedChapters.length})`],
                  ] as const).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setRunScope(val);
                        if (val === 'selected' && selectedChapterIds.size === 0 && activeChapter) {
                          setSelectedChapterIds(new Set([activeChapter.id]));
                        }
                      }}
                      className="px-3 h-8 rounded-full border-0 cursor-pointer"
                      style={{
                        fontSize: '13px',
                        background: runScope === val ? 'var(--accent)' : 'var(--bg-subtle)',
                        color: runScope === val ? 'var(--accent-ink)' : 'var(--ink-secondary)',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {runScope === 'chapter' && activeChapter && (
                <div className="text-right truncate" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                  当前目标：{activeChapter.title}
                </div>
              )}

              {runScope === 'selected' && (
                <div
                  className="max-h-44 overflow-y-auto rounded-xl px-2 py-1.5 space-y-0.5"
                  style={{ background: 'var(--bg-subtle)' }}
                >
                  {sortedChapters.map((ch) => {
                    const checked = selectedChapterIds.has(ch.id);
                    return (
                      <label
                        key={ch.id}
                        className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg cursor-pointer"
                        style={{ fontSize: '13px', color: 'var(--ink-primary)' }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            setSelectedChapterIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(ch.id)) next.delete(ch.id);
                              else next.add(ch.id);
                              return next;
                            });
                          }}
                          className="accent-[var(--accent)]"
                        />
                        <span className="truncate">{ch.title}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Pre-call Cost & Cache Hit Estimator */}
            {costEstimate && activeProvider && (
              <div className="px-4 py-3 rounded-xl space-y-1.5 tabular-nums" style={{ background: 'var(--bg-subtle)', fontSize: '13px' }}>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ink-secondary)' }}>当前模型</span>
                  <span>{activeProvider.name}（{activeProvider.model}）</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ink-secondary)' }}>预计总消耗</span>
                  <span>{costEstimate.estimatedTotalTokens.toLocaleString()} tokens，约 ¥{costEstimate.estimatedCostCny.toFixed(4)}</span>
                </div>
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ink-secondary)' }}>已启用省流护栏</span>
                  <span style={{ color: 'var(--accent)' }}>前缀冻结缓存 + 句号锚定</span>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={aiBusy || (runScope === 'selected' && targetAiChapters.length === 0)}
                onClick={async () => {
                  const hasKey = Boolean(activeProvider?.apiKey?.trim()) || activeProvider?.id === 'ollama';
                  if (!hasKey) {
                    setAiSheetOpen(false);
                    onOpenAiSetup?.();
                    return;
                  }
                  if (!selectedSkill || targetAiChapters.length === 0) return;
                  const controller = new AbortController();
                  aiAbortRef.current = controller;
                  setAiBusy(true);
                  setAiNotice('');
                  setAiStates(
                    targetAiChapters.map((c) => ({
                      chapterId: c.id,
                      title: c.title,
                      status: 'pending',
                      message: '等待队列',
                    }))
                  );
                  try {
                    const res = await onRunAiOrganize(
                      targetAiChapters,
                      selectedSkill,
                      setAiStates,
                      controller.signal
                    );
                    if (controller.signal.aborted) {
                      setAiNotice('已中止后台整理任务');
                    } else {
                      setAiNotice(
                        res.haltedByFuse
                          ? '已触发预算熔断保护，任务已安全停止'
                          : `处理完成，共消耗 ${res.totalTokensUsed.toLocaleString()} tokens（缓存命中 ${res.totalCachedTokens.toLocaleString()}）`
                      );
                    }
                  } finally {
                    aiAbortRef.current = null;
                    setAiBusy(false);
                  }
                }}
                className="flex-1 h-11 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-45"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
              >
                {aiBusy
                  ? `后台整理中 (${aiDoneCount}/${aiTotalCount || targetAiChapters.length})…`
                  : activeProvider?.apiKey?.trim() || activeProvider?.id === 'ollama'
                    ? `开始 AI 整理（${targetAiChapters.length} 章）`
                    : '未配置 API Key，去引导配置'}
              </button>
              {aiBusy && (
                <button
                  type="button"
                  onClick={() => aiAbortRef.current?.abort()}
                  aria-label="中止任务"
                  className="h-11 px-3.5 rounded-xl border-0 cursor-pointer font-medium flex items-center gap-1 shrink-0"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--danger)', fontSize: '13px' }}
                >
                  <StopCircle size={17} />
                  <span>中止</span>
                </button>
              )}
            </div>

            {aiBusy && (
              <p className="m-0 text-center" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                关闭窗口后后台仍会继续运行，右上角进度环可随时查看或中止
              </p>
            )}

            {aiNotice && (
              <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl" style={{ background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: '13px' }}>
                <WarningCircle size={17} />
                <span>{aiNotice}</span>
              </div>
            )}

            {aiStates.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {aiStates.map((st) => (
                  <div
                    key={st.chapterId}
                    className="flex items-center justify-between gap-2 py-2"
                    style={{ borderBottom: '0.5px solid var(--hairline)', fontSize: '13px' }}
                  >
                    <span className="truncate">{st.title}</span>
                    <span style={{ color: st.status === 'error' || st.status === 'aborted' ? 'var(--danger)' : 'var(--ink-secondary)' }}>
                      {st.message ?? st.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </BottomSheet>

      <BottomSheet
        open={Boolean(pendingDeleteOutline)}
        onClose={() => setPendingDeleteOutline(null)}
        title="删除大纲确认"
        detent="half"
      >
        {pendingDeleteOutline && (
          <div className="space-y-5">
            <p className="m-0 leading-relaxed" style={{ fontSize: '15px', color: 'var(--ink-secondary)' }}>
              当前大纲包含 <span className="tabular-nums font-medium" style={{ color: 'var(--ink-primary)' }}>{pendingDeleteOutline.nodeCount}</span> 个节点，删除后将从本节原文章节内容中移除。
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setPendingDeleteOutline(null)}
                className="flex-1 h-11 rounded-xl border-0 cursor-pointer font-medium"
                style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '15px' }}
              >
                保留大纲
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingDeleteOutline.blockId;
                  setPendingDeleteOutline(null);
                  handleDeleteBlock(targetId);
                }}
                className="flex-1 h-11 rounded-xl border-0 cursor-pointer font-medium"
                style={{ background: 'var(--danger)', color: '#FFFFFF', fontSize: '15px' }}
              >
                确认删除
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      {linkPicker && typeof document !== 'undefined' && createPortal(
        <div
          ref={linkPopoverRef}
          data-link-popover="true"
          role="dialog"
          aria-label="添加链接"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 rounded-2xl p-3 animate-pop-in flex flex-col gap-2.5"
          style={{
            width: 'min(320px, calc(100vw - 24px))',
            left: `${linkPopoverPos?.left ?? Math.min(Math.max(12, linkPicker.anchorRect.left), window.innerWidth - Math.min(320, window.innerWidth - 24) - 12)}px`,
            top: `${linkPopoverPos?.top ?? Math.max(12, linkPicker.anchorRect.bottom + 8)}px`,
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            boxShadow: '0 10px 28px -6px rgba(0, 0, 0, 0.14)',
            color: 'var(--ink-primary)',
            fontFamily: 'var(--font-sans)',
            fontSize: '13px',
          }}
        >
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <SegmentedControl
                ariaLabel="链接类型"
                value={linkTab}
                onChange={(val) => {
                  setLinkTab(val);
                  setLinkUrlError('');
                }}
                fullWidth
                size="sm"
                options={[
                  { id: 'internal', label: '站内笔记' },
                  { id: 'external', label: '外部网页' },
                ]}
              />
            </div>
            {linkPicker.hasExisting && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  const res = linkPicker.editor.applyFormat({ type: 'wikilink', remove: true });
                  if (res && !res.noSelection) {
                    setActiveFormats(linkPicker.editor.getActiveFormats());
                    showWikiToast('已移除链接');
                  }
                  closeLinkPicker();
                }}
                aria-label="移除链接"
                title="移除链接"
                className="h-8 px-2.5 rounded-full border-0 cursor-pointer inline-flex items-center gap-1 shrink-0"
                style={{ background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: '13px' }}
              >
                <LinkBreak size={14} />
                <span>移除</span>
              </button>
            )}
          </div>

          {linkTab === 'internal' ? (
            <div className="flex flex-col gap-2">
              <div
                className="flex items-center gap-2 px-2.5 h-9 rounded-xl"
                style={{ background: 'var(--bg-subtle)' }}
              >
                <MagnifyingGlass size={14} style={{ color: 'var(--ink-tertiary)' }} className="shrink-0" />
                <input
                  type="text"
                  inputMode="search"
                  autoFocus
                  value={linkSearchQuery}
                  onChange={(e) => setLinkSearchQuery(e.target.value)}
                  placeholder="搜索书名、章节或标题…"
                  className="flex-1 min-w-0 bg-transparent border-0 outline-none p-0"
                  style={{ fontSize: '13px', color: 'var(--ink-primary)' }}
                />
                {linkSearchQuery && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setLinkSearchQuery('')}
                    aria-label="清空搜索"
                    className="bg-transparent border-0 p-0 cursor-pointer flex items-center shrink-0"
                    style={{ color: 'var(--ink-tertiary)' }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-[var(--hairline)]">
                {filteredLinkCandidates.length === 0 ? (
                  <div className="py-5 px-2 text-center space-y-2" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                    <div>未找到匹配的站内笔记或标题</div>
                    {linkSearchQuery.trim() && (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setLinkSearchQuery('')}
                        className="px-3 h-8 rounded-full border-0 cursor-pointer"
                        style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '13px' }}
                      >
                        清空搜索
                      </button>
                    )}
                  </div>
                ) : (
                  filteredLinkCandidates.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const res = linkPicker.editor.applyFormat({ type: 'wikilink', target: item.title });
                        if (res && !res.noSelection) {
                          setActiveFormats(linkPicker.editor.getActiveFormats());
                          showWikiToast(`已添加链接「${item.title}」`);
                        }
                        closeLinkPicker();
                      }}
                      className="w-full text-left px-2 py-2 bg-transparent border-0 cursor-pointer hover:bg-black/5 flex items-start gap-2 rounded-lg"
                    >
                      <span className="mt-0.5 shrink-0" style={{ color: 'var(--ink-tertiary)' }}>
                        {item.kind === 'book' ? (
                          <BookOpen size={15} />
                        ) : item.kind === 'heading' ? (
                          <TreeStructure size={15} style={{ color: 'var(--fmt-link)' }} />
                        ) : (
                          <FileText size={15} />
                        )}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block truncate font-medium" style={{ fontSize: '14px', color: 'var(--ink-primary)' }}>
                          {item.title}
                        </span>
                        <span className="block truncate" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                          {item.subtitle}
                        </span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const raw = linkUrlInput.trim();
                if (!raw) {
                  setLinkUrlError('请输入网页地址');
                  return;
                }
                if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw) && !/^https?:\/\//i.test(raw)) {
                  setLinkUrlError('仅支持 http 或 https 网页链接');
                  return;
                }
                const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
                try {
                  const parsed = new URL(normalized);
                  if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
                    setLinkUrlError('请输入有效的网页地址');
                    return;
                  }
                } catch {
                  setLinkUrlError('请输入有效的网页地址');
                  return;
                }
                const res = linkPicker.editor.applyFormat({ type: 'wikilink', url: normalized });
                if (res && !res.noSelection) {
                  setActiveFormats(linkPicker.editor.getActiveFormats());
                  showWikiToast('已添加网页链接');
                }
                closeLinkPicker();
              }}
            >
              <input
                type="text"
                inputMode="url"
                autoFocus
                value={linkUrlInput}
                onChange={(e) => {
                  setLinkUrlInput(e.target.value);
                  if (linkUrlError) setLinkUrlError('');
                }}
                placeholder="https://example.com"
                className="w-full h-9 px-3 rounded-xl border-0 outline-none"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--ink-primary)',
                  fontSize: '13px',
                }}
              />
              {linkUrlError ? (
                <div style={{ fontSize: '13px', color: 'var(--danger)' }}>{linkUrlError}</div>
              ) : (
                <div style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
                  省略协议时自动补全 https://
                </div>
              )}
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                className="w-full h-9 rounded-xl border-0 cursor-pointer font-medium"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '14px' }}
              >
                确认添加
              </button>
            </form>
          )}
        </div>,
        document.body
      )}

      {tagPicker && typeof document !== 'undefined' && createPortal(
        <div
          ref={tagPopoverRef}
          data-tag-popover="true"
          role="dialog"
          aria-label="插入标签"
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 rounded-2xl p-3 animate-pop-in flex flex-col gap-2.5"
          style={{
            width: 'min(300px, calc(100vw - 24px))',
            left: `${tagPopoverPos?.left ?? Math.min(Math.max(12, tagPicker.anchorRect.left), window.innerWidth - Math.min(300, window.innerWidth - 24) - 12)}px`,
            top: `${tagPopoverPos?.top ?? Math.max(12, tagPicker.anchorRect.bottom + 8)}px`,
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            boxShadow: '0 10px 28px -6px rgba(0, 0, 0, 0.14)',
            color: 'var(--ink-primary)',
            fontFamily: 'var(--font-sans)',
            fontSize: '13px',
          }}
        >
          {availableTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {availableTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const res = tagPicker.editor.applyFormat({ type: 'insertTag', tag });
                    if (res) {
                      setActiveFormats(tagPicker.editor.getActiveFormats());
                    }
                    closeTagPicker();
                  }}
                  className="inline-flex items-center gap-0.5 h-7 px-2.5 rounded-full border-0 cursor-pointer hover:opacity-85"
                  style={{
                    background: 'var(--bg-subtle)',
                    color: 'var(--accent)',
                    fontSize: '13px',
                    fontWeight: 500,
                  }}
                >
                  <Hash size={13} />
                  <span>{tag}</span>
                </button>
              ))}
            </div>
          )}

          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = tagInput.replace(/^#+/, '').trim();
              if (!clean) return;
              const res = tagPicker.editor.applyFormat({ type: 'insertTag', tag: clean });
              if (res) {
                setActiveFormats(tagPicker.editor.getActiveFormats());
              }
              closeTagPicker();
            }}
          >
            <input
              type="text"
              autoFocus
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="输入新标签名，回车插入"
              className="flex-1 min-w-0 h-9 px-3 rounded-xl border-0 outline-none"
              style={{
                background: 'var(--bg-subtle)',
                color: 'var(--ink-primary)',
                fontSize: '13px',
              }}
            />
            <button
              type="submit"
              onMouseDown={(e) => e.preventDefault()}
              disabled={!tagInput.replace(/^#+/, '').trim()}
              className="h-9 px-3.5 rounded-xl border-0 cursor-pointer font-medium shrink-0 disabled:opacity-45"
              style={{
                background: 'var(--accent)',
                color: 'var(--accent-ink)',
                fontSize: '13px',
              }}
            >
              插入
            </button>
          </form>
        </div>,
        document.body
      )}

      {wikiToast && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`fixed left-1/2 -translate-x-1/2 bottom-20 z-50 px-4 py-2 rounded-full animate-pop-in flex items-center gap-2.5 max-w-[calc(100vw-32px)] ${
            toastActionCard ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
          style={{
            background: 'var(--bg-surface)',
            border: '1px solid var(--hairline)',
            color: 'var(--ink-primary)',
            fontSize: '13px',
            fontFamily: 'var(--font-sans)',
          }}
        >
          <span className="truncate">{wikiToast}</span>
          {toastActionCard && (
            <button
              type="button"
              onClick={() => {
                const target = lastCreatedCard && lastCreatedCard.id === toastActionCard.id ? lastCreatedCard : toastActionCard;
                setEditingCard(target);
                setWikiToast('');
                setToastActionCard(null);
              }}
              className="px-2.5 h-7 rounded-full border-0 cursor-pointer font-medium shrink-0"
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontSize: '13px',
              }}
            >
              修正卡片
            </button>
          )}
        </div>
      )}

      <FlashcardEditorSheet
        open={Boolean(editingCard)}
        card={editingCard}
        onClose={() => setEditingCard(null)}
        onSave={async (cardId, patch) => {
          await onUpdateFlashcard?.(cardId, patch);
          setLastCreatedCard((prev) =>
            prev && prev.id === cardId ? { ...prev, ...patch } : prev
          );
          setEditingCard(null);
          showWikiToast('闪卡已更新');
        }}
        onDelete={
          onDeleteFlashcard
            ? async (cardId) => {
                await onDeleteFlashcard(cardId);
                setLastCreatedCard((prev) => (prev && prev.id === cardId ? null : prev));
                setEditingCard(null);
                showWikiToast('已删除闪卡');
              }
            : undefined
        }
      />

      <PdfPageSheet
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        blobId={book.sourceBlobIds[0]}
        initialPage={activeChapter?.pdfPageRange?.[0] ?? 1}
      />
      </div>
    </div>
  );
};
