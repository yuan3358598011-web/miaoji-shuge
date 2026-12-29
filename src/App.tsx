import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiProviderConfig,
  AiUsageLedger,
  AppSettings,
  BentoWidgetConfig,
  Book,
  Chapter,
  DiagnosticSnapshot,
  Flashcard,
  FsrsRating,
  Highlight,
  HighlightDensity,
  ReviewLog,
  SkillPackage,
  StudySessionSlice,
} from './core/domain/types';
import { DEFAULT_SETTINGS } from './core/domain/types';
import {
  db,
  deleteBookCascade,
  getSettings,
  readBinaryBlob,
  refreshBookCounts,
  saveBinaryBlob,
  updateSettings,
} from './core/storage/db';
import { ensureStarterData } from './core/seed';
import { detectSourceFormat, parseUploadedFile } from './core/parsers/documentParser';
import { runOfflineRuleHighlight } from './core/highlighters/ruleHighlighter';
import { applyFsrsRating, filterDueQueue } from './core/memory/fsrs';
import { buildFlashcardsForUncoveredHighlights } from './core/memory/clozeBuilder';
import { runAiBatchForChapters, type ChapterRunProgress } from './core/ai/aiPipeline';
import { fetchMubuByShareOrToken } from './core/connectors/mubuConnector';
import { exportBookToObsidianMarkdown } from './core/connectors/obsidianConnector';
import {
  exportSnapshotFromDb,
  importSnapshotIntoDb,
  packRembookArchive,
  unpackRembookArchive,
  WebDavTransport,
} from './core/sync/syncTransport';
import { buildOfflineDiagnostics } from './core/analytics/studyTelemetry';
import { createOutlineNodeId, serializeOutlineToMarkdown } from './core/connectors/outlineTree';
import { extractInlineHashtagsFromChapter, mergeBookTags } from './core/connectors/tags';
import { LiquidGlassNav, type MainTab } from './components/ui/LiquidGlassNav';
import { FloatingProgressRing, type GlobalProgressTask } from './components/ui/FloatingProgressRing';
import { BookshelfPage } from './components/bookshelf/BookshelfPage';
import { ImportSheet } from './components/bookshelf/ImportSheet';
import { ReaderView } from './components/reader/ReaderView';
import { StudyPage } from './components/study/StudyPage';
import { FlashcardSession } from './components/study/FlashcardSession';
import { SettingsPage } from './components/settings/SettingsPage';
import { AiProviderSheet } from './components/settings/AiProviderSheet';
import { AiSetupPromptSheet } from './components/settings/AiSetupPromptSheet';

function todayDateKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const COVER_VARIANTS: Book['coverVariant'][] = ['ivory', 'linen', 'stone', 'mist', 'slate'];

const TAB_ORDER: Record<MainTab, number> = { bookshelf: 0, study: 1, me: 2 };

export const App: React.FC = () => {
  const [ready, setReady] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('bookshelf');
  const [tabDir, setTabDir] = useState<'right' | 'left'>('right');

  const handleSelectTab = useCallback(
    (next: MainTab) => {
      if (next === activeTab) return;
      setTabDir(TAB_ORDER[next] >= TAB_ORDER[activeTab] ? 'right' : 'left');
      setActiveTab(next);
    },
    [activeTab]
  );

  const [books, setBooks] = useState<Book[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [studySlices, setStudySlices] = useState<StudySessionSlice[]>([]);
  const [reviewLogs, setReviewLogs] = useState<ReviewLog[]>([]);
  const [skills, setSkills] = useState<SkillPackage[]>([]);
  const [providers, setProviders] = useState<AiProviderConfig[]>([]);
  const [todayUsage, setTodayUsage] = useState<AiUsageLedger | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticSnapshot | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({});

  // Overlay states
  const [importOpen, setImportOpen] = useState(false);
  const [importInitialTab, setImportInitialTab] = useState<'create' | 'files'>('files');
  const [importTargetBookId, setImportTargetBookId] = useState<string | undefined>(undefined);
  const [aiPromptState, setAiPromptState] = useState<{ open: boolean; contextLabel: string }>({
    open: false,
    contextLabel: '',
  });
  const [guidedAiOpen, setGuidedAiOpen] = useState(false);
  const [globalTask, setGlobalTask] = useState<GlobalProgressTask | null>(null);
  const [readerState, setReaderState] = useState<{
    bookId: string;
    chapterId?: string;
    reciteMode?: boolean;
    editMode?: boolean;
  } | null>(null);
  const [flashcardQueue, setFlashcardQueue] = useState<Flashcard[] | null>(null);
  const [isRefreshingDiag, setIsRefreshingDiag] = useState(false);

  const reloadAll = useCallback(async () => {
    const [
      bks,
      chs,
      hls,
      fcs,
      sls,
      logs,
      sks,
      provs,
      usage,
      diag,
      st,
    ] = await Promise.all([
      db.books.toArray(),
      db.chapters.toArray(),
      db.highlights.toArray(),
      db.flashcards.toArray(),
      db.studySlices.toArray(),
      db.reviewLogs.toArray(),
      db.skills.toArray(),
      db.providers.toArray(),
      db.aiUsage.get(todayDateKey()),
      db.diagnostics.get('latest'),
      getSettings(db),
    ]);

    setBooks(bks);
    setChapters(chs);
    setHighlights(hls);
    setFlashcards(fcs);
    setStudySlices(sls);
    setReviewLogs(logs);
    setSkills(sks);
    setProviders(provs);
    setTodayUsage(usage ?? null);
    setSettings(st);
    setDiagnostics(diag ?? buildOfflineDiagnostics(bks, fcs, sls, logs));

    // Load custom cover object URLs
    const nextCovers: Record<string, string> = {};
    for (const b of bks) {
      if (b.customCoverBlobId) {
        const blob = await readBinaryBlob(b.customCoverBlobId, db);
        if (blob && blob.data.byteLength > 0) {
          nextCovers[b.id] = URL.createObjectURL(new Blob([blob.data], { type: blob.mimeType }));
        }
      }
    }
    setCoverUrls((prev) => {
      Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
      return nextCovers;
    });
  }, []);

  useEffect(() => {
    void ensureStarterData()
      .then(() => reloadAll())
      .finally(() => setReady(true));
  }, [reloadAll]);

  // Sync theme to document.documentElement.dataset.theme
  useEffect(() => {
    const applyTheme = () => {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const effectiveTheme =
        settings.followSystemDark && prefersDark ? 'apple-obsidian' : settings.theme;
      document.documentElement.dataset.theme = effectiveTheme;
    };
    applyTheme();
    if (!settings.followSystemDark || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyTheme();
    mq.addEventListener?.('change', handler);
    return () => mq.removeEventListener?.('change', handler);
  }, [settings.theme, settings.followSystemDark]);

  const activeProvider = useMemo(
    () => providers.find((p) => p.isActive) ?? providers[0],
    [providers]
  );

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await updateSettings(patch, db);
    setSettings(next);
  }, []);

  const handleImportFiles = useCallback(
    async (
      files: File[],
      options: { targetBookId?: string; autoHighlight: boolean; density: HighlightDensity; extraTags?: string[] }
    ) => {
      const now = Date.now();
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const parsed = await parseUploadedFile(file);
        const buf = await file.arrayBuffer();
        const sourceBlobId = `blob-${now}-${i}-${Math.random().toString(36).slice(2, 7)}`;
        await saveBinaryBlob(sourceBlobId, file.name, file.type || 'application/octet-stream', buf, db);

        for (const emb of parsed.embeddedBlobs) {
          await saveBinaryBlob(emb.id, emb.name, emb.mimeType, emb.data, db);
        }

        let targetBookId = options.targetBookId;
        if (!targetBookId) {
          targetBookId = `book-${now}-${i}-${Math.random().toString(36).slice(2, 7)}`;
          const baseTags =
            parsed.origin === 'mubu'
              ? ['幕布']
              : parsed.origin === 'obsidian'
                ? mergeBookTags(['Obsidian'], parsed.tags)
                : [];
          const newBook: Book = {
            id: targetBookId,
            title: parsed.title,
            tags: mergeBookTags(baseTags, options.extraTags ?? []),
            origin: parsed.origin,
            primaryFormat: detectSourceFormat(file.name) ?? 'txt',
            coverVariant: COVER_VARIANTS[(books.length + i) % COVER_VARIANTS.length],
            sourceBlobIds: [sourceBlobId],
            chapterCount: parsed.chapters.length,
            highlightCount: 0,
            lastOpenedAt: now,
            progressPct: 0,
            createdAt: now,
            updatedAt: now,
          };
          await db.books.put(newBook);
        } else {
          const existing = await db.books.get(targetBookId);
          if (existing) {
            await db.books.put({
              ...existing,
              tags: mergeBookTags(existing.tags, options.extraTags ?? []),
              sourceBlobIds: [...existing.sourceBlobIds, sourceBlobId],
              updatedAt: now,
            });
          }
        }

        const existingChCount = await db.chapters.where('bookId').equals(targetBookId).count();
        for (let cIdx = 0; cIdx < parsed.chapters.length; cIdx += 1) {
          const ch = parsed.chapters[cIdx];
          const chId = `ch-${now}-${i}-${cIdx}-${Math.random().toString(36).slice(2, 6)}`;
          const chapterRow: Chapter = {
            id: chId,
            bookId: targetBookId,
            title: ch.title,
            order: existingChCount + cIdx,
            sourceFileName: file.name,
            sourceFormat: detectSourceFormat(file.name) ?? 'txt',
            blocks: ch.blocks,
            structuredNoteMd: ch.structuredNoteMd,
            isScannedNoTextLayer: ch.isScannedNoTextLayer,
            createdAt: now,
          };

          const importedForChapter: Highlight[] = parsed.highlights
            .filter((h) => h.chapterId === ch.id)
            .map((h) => ({ ...h, bookId: targetBookId!, chapterId: chId }));

          if (importedForChapter.length > 0) {
            await db.highlights.bulkPut(importedForChapter);
          }

          if (options.autoHighlight) {
            const res = runOfflineRuleHighlight(
              targetBookId,
              chapterRow,
              options.density,
              importedForChapter
            );
            const importedIds = new Set(importedForChapter.map((h) => h.id));
            const newRuleHighlights = res.highlights.filter((h) => !importedIds.has(h.id));
            if (newRuleHighlights.length > 0) {
              await db.highlights.bulkPut(newRuleHighlights);
            }
            if (res.flashcards.length > 0) {
              await db.flashcards.bulkPut(res.flashcards);
            }
            if (!chapterRow.structuredNoteMd.trim() && res.structuredNoteMd.trim()) {
              chapterRow.structuredNoteMd = res.structuredNoteMd;
            }
          }

          await db.chapters.put(chapterRow);
        }

        await refreshBookCounts(targetBookId, db);
      }
      await reloadAll();
    },
    [books.length, reloadAll]
  );

  const handleImportMubuShare = useCallback(
    async (shareUrl: string, options: { targetBookId?: string; extraTags?: string[] }) => {
      const parsed = await fetchMubuByShareOrToken({
        shareUrl,
        token: settings.mubuToken,
        proxyBase: settings.mubuShareProxy,
      });
      const now = Date.now();
      let targetBookId = options.targetBookId;
      if (!targetBookId) {
        targetBookId = `book-mubu-${now}`;
        await db.books.put({
          id: targetBookId,
          title: parsed.title,
          tags: mergeBookTags(['幕布'], options.extraTags ?? []),
          origin: 'mubu',
          primaryFormat: 'html',
          coverVariant: 'linen',
          sourceBlobIds: [],
          chapterCount: parsed.chapters.length,
          highlightCount: 0,
          lastOpenedAt: now,
          progressPct: 0,
          createdAt: now,
          updatedAt: now,
        });
      } else if (options.extraTags?.length) {
        const existing = await db.books.get(targetBookId);
        if (existing) {
          await db.books.put({
            ...existing,
            tags: mergeBookTags(existing.tags, options.extraTags),
            updatedAt: now,
          });
        }
      }
      const existingChCount = await db.chapters.where('bookId').equals(targetBookId).count();
      for (let idx = 0; idx < parsed.chapters.length; idx += 1) {
        const ch = parsed.chapters[idx];
        const chapterRow: Chapter = {
          id: `ch-mubu-${now}-${idx}`,
          bookId: targetBookId,
          title: ch.title,
          order: existingChCount + idx,
          sourceFileName: 'mubu-share.html',
          sourceFormat: 'html',
          blocks: ch.blocks,
          structuredNoteMd: ch.structuredNoteMd,
          createdAt: now,
        };
        await db.chapters.put(chapterRow);
        const res = runOfflineRuleHighlight(targetBookId, chapterRow, settings.highlightDensity);
        if (res.highlights.length > 0) await db.highlights.bulkPut(res.highlights);
      }
      await refreshBookCounts(targetBookId, db);
      await reloadAll();
    },
    [reloadAll, settings.highlightDensity, settings.mubuShareProxy, settings.mubuToken]
  );

  const handleDeleteBook = useCallback(
    async (bookId: string) => {
      await deleteBookCascade(bookId, db);
      await reloadAll();
    },
    [reloadAll]
  );

  const handleUpdateCoverVariant = useCallback(
    async (bookId: string, variant: Book['coverVariant']) => {
      const b = await db.books.get(bookId);
      if (!b) return;
      await db.books.put({ ...b, coverVariant: variant, updatedAt: Date.now() });
      await reloadAll();
    },
    [reloadAll]
  );

  const handleUploadCustomCover = useCallback(
    async (bookId: string, file: File) => {
      const b = await db.books.get(bookId);
      if (!b) return;
      const buf = await file.arrayBuffer();
      const blobId = `cover-${bookId}-${Date.now()}`;
      await saveBinaryBlob(blobId, file.name, file.type || 'image/jpeg', buf, db);
      await db.books.put({ ...b, customCoverBlobId: blobId, updatedAt: Date.now() });
      await reloadAll();
    },
    [reloadAll]
  );

  const handleExportObsidian = useCallback(
    async (book: Book) => {
      const bookChapters = chapters
        .filter((c) => c.bookId === book.id)
        .sort((a, b) => a.order - b.order);
      const bookHighlights = highlights.filter((h) => h.bookId === book.id);
      const bookCards = flashcards.filter((f) => f.bookId === book.id);
      const md = exportBookToObsidianMarkdown(book, bookChapters, bookHighlights, bookCards);
      downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${book.title}.md`);
    },
    [chapters, flashcards, highlights]
  );

  const handleAddManualHighlight = useCallback(
    async (chapterId: string, blockId: string, text: string, startOffset: number, endOffset: number) => {
      const ch = chapters.find((c) => c.id === chapterId);
      if (!ch) return;
      const hl: Highlight = {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        bookId: ch.bookId,
        chapterId,
        blockId,
        text,
        startOffset,
        endOffset,
        source: 'manual',
        createdAt: Date.now(),
      };
      await db.highlights.put(hl);
      await refreshBookCounts(ch.bookId, db);
      await reloadAll();
    },
    [chapters, reloadAll]
  );

  const handleRemoveHighlight = useCallback(
    async (highlightId: string) => {
      const hl = await db.highlights.get(highlightId);
      await db.highlights.delete(highlightId);
      if (hl) await refreshBookCounts(hl.bookId, db);
      await reloadAll();
    },
    [reloadAll]
  );

  const handleClearHighlightsBySource = useCallback(
    async (chapterId: string, source: Highlight['source']) => {
      const ch = await db.chapters.get(chapterId);
      if (!ch) return;
      const toRemove = await db.highlights
        .where('chapterId')
        .equals(chapterId)
        .filter((h) => h.source === source)
        .primaryKeys();
      if (toRemove.length > 0) {
        await db.highlights.bulkDelete(toRemove);
        await refreshBookCounts(ch.bookId, db);
        await reloadAll();
      }
    },
    [reloadAll]
  );

  const handleCreateBlankNote = useCallback(
    async (options: { title: string; tags: string[]; coverVariant: Book['coverVariant'] }) => {
      const now = Date.now();
      const bookId = `book-note-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const chId = `ch-note-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const rootNode = { id: createOutlineNodeId(), text: '核心观点', children: [] };
      const book: Book = {
        id: bookId,
        title: options.title,
        tags: options.tags.length > 0 ? options.tags : ['笔记'],
        origin: 'local',
        primaryFormat: 'md',
        coverVariant: options.coverVariant,
        sourceBlobIds: [],
        chapterCount: 1,
        highlightCount: 0,
        lastOpenedAt: now,
        progressPct: 0,
        createdAt: now,
        updatedAt: now,
      };
      const ch: Chapter = {
        id: chId,
        bookId,
        title: options.title,
        order: 0,
        sourceFileName: `${options.title}.md`,
        sourceFormat: 'md',
        blocks: [{ id: `blk-${now}`, type: 'outline', items: [rootNode] }],
        structuredNoteMd: serializeOutlineToMarkdown([rootNode], options.title),
        createdAt: now,
      };
      await db.books.put(book);
      await db.chapters.put(ch);
      await reloadAll();
      setReaderState({ bookId, chapterId: chId, editMode: true });
    },
    [reloadAll]
  );

  const handleUpdateBookTags = useCallback(async (bookId: string, nextTags: string[]) => {
    const normalized = mergeBookTags([], nextTags);
    const now = Date.now();
    setBooks((prev) =>
      prev.map((b) => (b.id === bookId ? { ...b, tags: normalized, updatedAt: now } : b))
    );
    await db.books.update(bookId, { tags: normalized, updatedAt: now });
  }, []);

  const handleUpdateChapter = useCallback(
    async (chapter: Chapter) => {
      // Zero-lag save: update only this chapter in memory and IndexedDB (never reloadAll!)
      setChapters((prev) => prev.map((c) => (c.id === chapter.id ? chapter : c)));
      await db.chapters.put(chapter);

      const inlineTags = extractInlineHashtagsFromChapter(chapter);
      if (inlineTags.length > 0) {
        const targetBook = await db.books.get(chapter.bookId);
        if (targetBook) {
          const merged = mergeBookTags(targetBook.tags, inlineTags);
          const changed =
            merged.length !== targetBook.tags.length ||
            merged.some((t, idx) => t !== targetBook.tags[idx]);
          if (changed) {
            const now = Date.now();
            setBooks((prev) =>
              prev.map((b) =>
                b.id === chapter.bookId ? { ...b, tags: merged, updatedAt: now } : b
              )
            );
            await db.books.update(chapter.bookId, { tags: merged, updatedAt: now });
          }
        }
      }
    },
    []
  );

  const handleSplitBookChaptersByDepth2 = useCallback(
    async (bookId: string): Promise<number> => {
      const bookChapters = (await db.chapters.where('bookId').equals(bookId).toArray()).sort(
        (a, b) => a.order - b.order
      );
      const now = Date.now();
      const newChapters: Chapter[] = [];
      const chapterIdRemap = new Map<string, string>(); // blockId/nodeId -> newChapterId
      let order = 0;

      const collectNodeIds = (nodes: Array<{ id: string; children: any[] }>, newChId: string) => {
        for (const n of nodes) {
          chapterIdRemap.set(n.id, newChId);
          if (n.children?.length) collectNodeIds(n.children, newChId);
        }
      };

      for (const ch of bookChapters) {
        const outlineBlk = ch.blocks.find((b) => b.type === 'outline');
        if (!outlineBlk || outlineBlk.type !== 'outline' || outlineBlk.items.length === 0) {
          newChapters.push({ ...ch, order: order++ });
          continue;
        }
        // Only split if there are multiple level-1 nodes with children
        const splittable = outlineBlk.items.filter((n) => n.children.length > 0);
        if (splittable.length <= 1 && outlineBlk.items.length <= 1) {
          newChapters.push({ ...ch, order: order++ });
          continue;
        }
        for (const node of outlineBlk.items) {
          const newChId = `ch-${now}-${order}-${Math.random().toString(36).slice(2, 6)}`;
          const newTitle = `${ch.title} · ${node.text.trim() || `第 ${order + 1} 节`}`;
          const children = node.children.length > 0 ? node.children : [];
          collectNodeIds([node, ...children], newChId);
          const blocks: Chapter['blocks'] = [
            { id: `blk-${now}-${order}-h`, type: 'heading', level: 2, text: newTitle },
            ...(node.note ? [{ id: `blk-${now}-${order}-n`, type: 'paragraph' as const, text: node.note }] : []),
            ...(children.length > 0 ? [{ id: `blk-${now}-${order}-ol`, type: 'outline' as const, items: children }] : []),
          ];
          newChapters.push({
            id: newChId,
            bookId,
            title: newTitle,
            order: order++,
            sourceFileName: ch.sourceFileName,
            sourceFormat: ch.sourceFormat,
            blocks,
            structuredNoteMd: serializeOutlineToMarkdown(children, newTitle),
            createdAt: now,
          });
        }
      }

      if (newChapters.length <= bookChapters.length) return bookChapters.length;

      const existingHighlights = await db.highlights.where('bookId').equals(bookId).toArray();
      const remappedHighlights = existingHighlights
        .map((h) => {
          const nextChId = chapterIdRemap.get(h.blockId);
          return nextChId ? { ...h, chapterId: nextChId } : h;
        });

      await db.transaction('rw', [db.chapters, db.highlights], async () => {
        await db.chapters.where('bookId').equals(bookId).delete();
        await db.chapters.bulkPut(newChapters);
        if (remappedHighlights.length > 0) {
          await db.highlights.bulkPut(remappedHighlights);
        }
      });
      await refreshBookCounts(bookId, db);
      await reloadAll();
      return newChapters.length;
    },
    [reloadAll]
  );

  const handleCreateChapter = useCallback(
    async (bookId: string, title?: string): Promise<string> => {
      const now = Date.now();
      const existingCount = await db.chapters.where('bookId').equals(bookId).count();
      const chId = `ch-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const finalTitle = (title ?? `第 ${existingCount + 1} 节`).trim() || `第 ${existingCount + 1} 节`;
      const rootNode = { id: createOutlineNodeId(), text: '', children: [] };
      const ch: Chapter = {
        id: chId,
        bookId,
        title: finalTitle,
        order: existingCount,
        sourceFileName: `${finalTitle}.md`,
        sourceFormat: 'md',
        blocks: [{ id: `blk-${now}`, type: 'outline', items: [rootNode] }],
        structuredNoteMd: serializeOutlineToMarkdown([rootNode], finalTitle),
        createdAt: now,
      };
      await db.chapters.put(ch);
      await refreshBookCounts(bookId, db);
      await reloadAll();
      return chId;
    },
    [reloadAll]
  );

  const handleDeleteChapter = useCallback(
    async (chapterId: string) => {
      const ch = await db.chapters.get(chapterId);
      if (!ch) return;
      await db.highlights.where('chapterId').equals(chapterId).delete();
      await db.flashcards.where('chapterId').equals(chapterId).delete();
      await db.chapters.delete(chapterId);
      await refreshBookCounts(ch.bookId, db);
      await reloadAll();
    },
    [reloadAll]
  );

  const handleMoveChapter = useCallback(
    async (chapterId: string, dir: 'up' | 'down') => {
      const target = await db.chapters.get(chapterId);
      if (!target) return;
      const list = (await db.chapters.where('bookId').equals(target.bookId).toArray()).sort(
        (a, b) => a.order - b.order
      );
      const idx = list.findIndex((c) => c.id === chapterId);
      const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
      const copy = [...list];
      const [moved] = copy.splice(idx, 1);
      copy.splice(swapIdx, 0, moved);
      await db.chapters.bulkPut(copy.map((c, order) => ({ ...c, order })));
      await reloadAll();
    },
    [reloadAll]
  );

  const handleCreateFlashcardFromText = useCallback(
    async (
      chapterId: string,
      front: string,
      back: string,
      sourceExcerpt?: string
    ): Promise<Flashcard | null> => {
      const ch = chapters.find((c) => c.id === chapterId) ?? (await db.chapters.get(chapterId));
      if (!ch) return null;
      const now = Date.now();
      const card: Flashcard = {
        id: `fc-${now}-${Math.random().toString(36).slice(2, 6)}`,
        bookId: ch.bookId,
        chapterId,
        kind: 'cloze',
        front,
        back,
        ...(sourceExcerpt !== undefined ? { sourceExcerpt } : {}),
        stability: 1.5,
        difficulty: 5,
        elapsedDays: 0,
        scheduledDays: 0,
        reps: 0,
        lapses: 0,
        state: 'new',
        dueAt: now,
        createdAt: now,
      };
      await db.flashcards.put(card);
      await reloadAll();
      return card;
    },
    [chapters, reloadAll]
  );

  const handleUpdateFlashcard = useCallback(
    async (
      cardId: string,
      patch: { front: string; back: string; sourceExcerpt?: string }
    ) => {
      const existing = await db.flashcards.get(cardId);
      if (existing) {
        await db.flashcards.put({ ...existing, ...patch });
      }
      setFlashcards((prev) =>
        prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c))
      );
      setFlashcardQueue((prev) =>
        prev ? prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c)) : prev
      );
    },
    []
  );

  const handleDeleteFlashcard = useCallback(async (cardId: string) => {
    await db.flashcards.delete(cardId);
    setFlashcards((prev) => prev.filter((c) => c.id !== cardId));
    setFlashcardQueue((prev) => (prev ? prev.filter((c) => c.id !== cardId) : prev));
  }, []);

  const handleRunRuleHighlight = useCallback(
    async (chapter: Chapter, density: HighlightDensity): Promise<{ addedCount: number }> => {
      // Clear previous rule-generated highlights so low/medium/high visibly produce distinct results
      const existingAll = await db.highlights.where('chapterId').equals(chapter.id).toArray();
      const oldRuleIds = existingAll.filter((h) => h.source === 'rule').map((h) => h.id);
      if (oldRuleIds.length > 0) {
        await db.highlights.bulkDelete(oldRuleIds);
        const oldCardIds = await db.flashcards
          .where('chapterId')
          .equals(chapter.id)
          .filter((fc) => Boolean(fc.highlightId && oldRuleIds.includes(fc.highlightId)))
          .primaryKeys();
        if (oldCardIds.length > 0) await db.flashcards.bulkDelete(oldCardIds);
      }

      const keptHighlights = existingAll.filter((h) => h.source !== 'rule');
      const keptIds = new Set(keptHighlights.map((h) => h.id));
      const res = runOfflineRuleHighlight(chapter.bookId, chapter, density, keptHighlights);
      const newHighlights = res.highlights.filter((h) => !keptIds.has(h.id));

      if (newHighlights.length > 0) {
        await db.highlights.bulkPut(newHighlights);
      }

      const allHighlights = [...keptHighlights, ...newHighlights];
      const existingCards = await db.flashcards.where('chapterId').equals(chapter.id).toArray();
      const backfilledCards = buildFlashcardsForUncoveredHighlights(
        chapter.bookId,
        chapter,
        allHighlights,
        [...existingCards, ...res.flashcards]
      );
      const cardsToPut = [...res.flashcards, ...backfilledCards];
      if (cardsToPut.length > 0) {
        await db.flashcards.bulkPut(cardsToPut);
      }

      if (res.structuredNoteMd.trim()) {
        await db.chapters.put({ ...chapter, structuredNoteMd: res.structuredNoteMd });
      }
      await refreshBookCounts(chapter.bookId, db);
      await reloadAll();
      return { addedCount: newHighlights.length };
    },
    [reloadAll]
  );

  const handleRunAiOrganize = useCallback(
    async (
      targetChapters: Chapter[],
      skill: SkillPackage,
      onProgress: (states: ChapterRunProgress[]) => void,
      signal?: AbortSignal
    ) => {
      if (!activeProvider) {
        throw new Error('请先在「我的」页面配置 AI 模型引擎');
      }
      const res = await runAiBatchForChapters({
        bookId: targetChapters[0]?.bookId ?? '',
        chapters: targetChapters,
        skill,
        provider: activeProvider,
        signal,
        onProgress,
      });
      for (const [chapterId, item] of res.results.entries()) {
        const ch = targetChapters.find((c) => c.id === chapterId);
        if (!ch) continue;
        await db.chapters.put({
          ...ch,
          structuredNoteMd: item.structuredNoteMd,
          aiProcessedAt: Date.now(),
          aiSkillId: skill.id,
        });
        if (item.highlights.length > 0) await db.highlights.bulkPut(item.highlights);
        if (item.flashcards.length > 0) await db.flashcards.bulkPut(item.flashcards);
        await refreshBookCounts(ch.bookId, db);
      }
      await reloadAll();
      return {
        haltedByFuse: res.haltedByFuse,
        totalTokensUsed: res.totalTokensUsed,
        totalCachedTokens: res.totalCachedTokens,
      };
    },
    [activeProvider, reloadAll]
  );

  const handleRecordStudySeconds = useCallback(
    async (bookId: string, mode: 'recite', seconds: number) => {
      if (seconds <= 0) return;
      const now = Date.now();
      const slice: StudySessionSlice = {
        id: `slice-${now}-${Math.random().toString(36).slice(2, 6)}`,
        dateKey: todayDateKey(),
        bookId,
        mode,
        activeSeconds: seconds,
        cardsReviewed: 0,
        cardsPassed: 0,
        startedAt: now - seconds * 1000,
        endedAt: now,
      };
      await db.studySlices.put(slice);
      await reloadAll();
    },
    [reloadAll]
  );

  const handleRateCard = useCallback(
    async (card: Flashcard, rating: FsrsRating) => {
      const now = Date.now();
      const updated = applyFsrsRating(card, rating, now);
      const log: ReviewLog = {
        id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
        cardId: card.id,
        bookId: card.bookId,
        rating,
        elapsedDays: updated.elapsedDays,
        stabilityBefore: card.stability,
        stabilityAfter: updated.stability,
        reviewedAt: now,
      };
      await db.flashcards.put(updated);
      await db.reviewLogs.put(log);
    },
    []
  );

  const handleFinishFlashcardSession = useCallback(
    async (summary: {
      activeSeconds: number;
      cardsReviewed: number;
      cardsPassed: number;
      bookIds: string[];
    }) => {
      if (summary.activeSeconds > 0 || summary.cardsReviewed > 0) {
        const now = Date.now();
        const bookId = summary.bookIds[0] ?? books[0]?.id ?? 'unknown';
        await db.studySlices.put({
          id: `slice-fc-${now}`,
          dateKey: todayDateKey(),
          bookId,
          mode: 'flashcard',
          activeSeconds: summary.activeSeconds,
          cardsReviewed: summary.cardsReviewed,
          cardsPassed: summary.cardsPassed,
          startedAt: now - summary.activeSeconds * 1000,
          endedAt: now,
        });
      }
      setFlashcardQueue(null);
      await reloadAll();
    },
    [books, reloadAll]
  );

  const hasConfiguredAiKey = Boolean(activeProvider?.apiKey?.trim()) || activeProvider?.id === 'ollama';

  const handleRefreshDiagnostics = useCallback(async () => {
    setIsRefreshingDiag(true);
    try {
      const snap = buildOfflineDiagnostics(books, flashcards, studySlices, reviewLogs);
      await db.diagnostics.put(snap);
      setDiagnostics(snap);
      if (!hasConfiguredAiKey) {
        setAiPromptState({ open: true, contextLabel: 'AI 学情诊断' });
      }
    } finally {
      setIsRefreshingDiag(false);
    }
  }, [books, flashcards, studySlices, reviewLogs, hasConfiguredAiKey]);

  const handleStartDueReview = useCallback(
    (bookId?: string) => {
      const due = filterDueQueue(flashcards, Date.now(), bookId);
      if (due.length > 0) {
        setFlashcardQueue(due);
      } else if (bookId) {
        const bookCards = flashcards.filter((c) => c.bookId === bookId);
        if (bookCards.length > 0) setFlashcardQueue(bookCards);
      } else if (flashcards.length > 0) {
        setFlashcardQueue(flashcards.slice(0, 15));
      }
    },
    [flashcards]
  );

  const handleOrbAction = useCallback(() => {
    if (activeTab === 'bookshelf') {
      setImportTargetBookId(undefined);
      setImportOpen(true);
    } else if (activeTab === 'study') {
      handleStartDueReview();
    } else {
      void (async () => {
        const snap = await exportSnapshotFromDb({ includeSecrets: false }, db);
        const blob = await packRembookArchive(snap);
        downloadBlob(blob, `miaojishuge-backup-${todayDateKey()}.rembook.zip`);
      })();
    }
  }, [activeTab, handleStartDueReview]);

  const activeBook = useMemo(
    () => (readerState ? books.find((b) => b.id === readerState.bookId) : undefined),
    [books, readerState]
  );

  const activeBookChapters = useMemo(
    () =>
      readerState
        ? chapters
            .filter((c) => c.bookId === readerState.bookId)
            .sort((a, b) => a.order - b.order)
        : [],
    [chapters, readerState]
  );

  const activeBookHighlights = useMemo(
    () =>
      readerState ? highlights.filter((h) => h.bookId === readerState.bookId) : [],
    [highlights, readerState]
  );

  if (!ready) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ background: 'var(--bg-canvas)', color: 'var(--ink-secondary)', fontSize: '15px' }}
      >
        正在加载妙记书阁
      </div>
    );
  }

  return (
    <div
      className="min-h-screen"
      style={{ background: 'var(--bg-canvas)', color: 'var(--ink-primary)' }}
    >
      {readerState && activeBook ? (
        <ReaderView
          book={activeBook}
          chapters={activeBookChapters}
          highlights={activeBookHighlights}
          settings={settings}
          skills={skills}
          activeProvider={activeProvider}
          initialChapterId={readerState.chapterId}
          initialReciteMode={readerState.reciteMode}
          initialEditMode={readerState.editMode}
          onBack={() => setReaderState(null)}
          onUpdateSettings={(patch) => void handleUpdateSettings(patch)}
          onAddManualHighlight={(chId, blkId, text, start, end) =>
            void handleAddManualHighlight(chId, blkId, text, start, end)
          }
          onRemoveHighlight={(id) => void handleRemoveHighlight(id)}
          onClearHighlightsBySource={handleClearHighlightsBySource}
          onCreateFlashcardFromText={handleCreateFlashcardFromText}
          onUpdateFlashcard={handleUpdateFlashcard}
          onDeleteFlashcard={handleDeleteFlashcard}
          onRunRuleHighlight={handleRunRuleHighlight}
          onRunAiOrganize={handleRunAiOrganize}
          onOpenAiSetup={() =>
            setAiPromptState({ open: true, contextLabel: 'AI 技能包智能整理' })
          }
          onUpdateChapter={handleUpdateChapter}
          onCreateChapter={handleCreateChapter}
          onDeleteChapter={handleDeleteChapter}
          onMoveChapter={handleMoveChapter}
          onSplitChaptersByDepth2={handleSplitBookChaptersByDepth2}
          allBooks={books}
          allChapters={chapters}
          onJumpToBook={(bId, chId) => setReaderState({ bookId: bId, chapterId: chId })}
          onGlobalTaskChange={setGlobalTask}
          onRecordStudySeconds={(bId, mode, sec) =>
            void handleRecordStudySeconds(bId, mode, sec)
          }
        />
      ) : (
        <>
          <div
            key={activeTab}
            className={tabDir === 'right' ? 'animate-tab-slide-right' : 'animate-tab-slide-left'}
          >
          {activeTab === 'bookshelf' && (
            <BookshelfPage
              books={books}
              coverUrls={coverUrls}
              onOpenBook={(book) => setReaderState({ bookId: book.id })}
              onOpenImport={(targetId) => {
                setImportTargetBookId(targetId);
                setImportInitialTab('files');
                setImportOpen(true);
              }}
              onOpenCreateNote={() => {
                setImportTargetBookId(undefined);
                setImportInitialTab('create');
                setImportOpen(true);
              }}
              onDeleteBook={(id) => void handleDeleteBook(id)}
              onUpdateCoverVariant={(id, v) => void handleUpdateCoverVariant(id, v)}
              onUploadCustomCover={(id, file) => void handleUploadCustomCover(id, file)}
              onUpdateBookTags={(id, tags) => void handleUpdateBookTags(id, tags)}
              onExportObsidian={(book) => void handleExportObsidian(book)}
            />
          )}

          {activeTab === 'study' && (
            <StudyPage
              books={books}
              cards={flashcards}
              slices={studySlices}
              logs={reviewLogs}
              bentoLayout={settings.bentoLayout}
              onChangeBentoLayout={(next: BentoWidgetConfig[]) =>
                void handleUpdateSettings({ bentoLayout: next })
              }
              diagnostics={diagnostics}
              onRefreshDiagnostics={handleRefreshDiagnostics}
              isRefreshingDiagnostics={isRefreshingDiag}
              onStartDueReview={handleStartDueReview}
              onStartFullBookRecite={(bookId) =>
                setReaderState({ bookId, reciteMode: true })
              }
            />
          )}

          {activeTab === 'me' && (
            <SettingsPage
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              providers={providers}
              onSaveProvider={async (p) => {
                await db.providers.put(p);
                await reloadAll();
              }}
              onSelectActiveProvider={async (id) => {
                const all = await db.providers.toArray();
                await db.providers.bulkPut(
                  all.map((item) => ({ ...item, isActive: item.id === id }))
                );
                await reloadAll();
              }}
              todayUsage={todayUsage}
              skills={skills}
              onSaveSkill={async (skill) => {
                await db.skills.put(skill);
                await reloadAll();
              }}
              onDeleteSkill={async (skillId) => {
                await db.skills.delete(skillId);
                await reloadAll();
              }}
              books={books}
              onImportMubuFile={async (file) => {
                await handleImportFiles([file], {
                  autoHighlight: true,
                  density: settings.highlightDensity,
                });
              }}
              onPullMubuShareUrl={async (url) => {
                await handleImportMubuShare(url, {});
              }}
              onImportObsidianFiles={async (fileList) => {
                await handleImportFiles(Array.from(fileList), {
                  autoHighlight: true,
                  density: settings.highlightDensity,
                });
              }}
              onExportBookToObsidian={async (bookId) => {
                const b = books.find((item) => item.id === bookId);
                if (b) await handleExportObsidian(b);
              }}
              onExportBackupArchive={async () => {
                const snap = await exportSnapshotFromDb({ includeSecrets: false }, db);
                const blob = await packRembookArchive(snap);
                downloadBlob(blob, `miaojishuge-backup-${todayDateKey()}.rembook.zip`);
              }}
              onImportBackupArchive={async (file) => {
                const snap = await unpackRembookArchive(file);
                await importSnapshotIntoDb(snap, 'merge', db);
                await reloadAll();
              }}
              onTestWebDav={async () => {
                const latest = await getSettings(db);
                const adapter = new WebDavTransport(
                  latest.webdavUrl ?? '',
                  latest.webdavUser ?? '',
                  latest.webdavPassword ?? ''
                );
                return adapter.testConnection();
              }}
              onPushWebDav={async () => {
                const latest = await getSettings(db);
                const adapter = new WebDavTransport(
                  latest.webdavUrl ?? '',
                  latest.webdavUser ?? '',
                  latest.webdavPassword ?? ''
                );
                const snap = await exportSnapshotFromDb({ includeSecrets: false }, db);
                return adapter.push(snap);
              }}
              onPullWebDav={async () => {
                const latest = await getSettings(db);
                const adapter = new WebDavTransport(
                  latest.webdavUrl ?? '',
                  latest.webdavUser ?? '',
                  latest.webdavPassword ?? ''
                );
                const snap = await adapter.pull();
                if (snap) {
                  await importSnapshotIntoDb(snap, 'merge', db);
                  await reloadAll();
                  return { ok: true, message: '已从 WebDAV 拉取并合并' };
                }
                return { ok: false, message: 'WebDAV 远端暂无备份文件' };
              }}
            />
          )}
          </div>

          <LiquidGlassNav
            activeTab={activeTab}
            onSelectTab={handleSelectTab}
            onOrbAction={handleOrbAction}
            hidden={Boolean(readerState || flashcardQueue)}
          />
        </>
      )}

      {flashcardQueue && (
        <FlashcardSession
          cards={flashcardQueue}
          books={books}
          onRateCard={(card, rating) => void handleRateCard(card, rating)}
          onUpdateFlashcard={handleUpdateFlashcard}
          onDeleteFlashcard={handleDeleteFlashcard}
          onFinishSession={(summary) => void handleFinishFlashcardSession(summary)}
          onJumpToSource={(bookId, chapterId) => {
            setFlashcardQueue(null);
            setReaderState({ bookId, chapterId });
          }}
          onClose={() => setFlashcardQueue(null)}
        />
      )}

      <ImportSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        books={books}
        targetBookId={importTargetBookId}
        initialTab={importInitialTab}
        defaultDensity={settings.highlightDensity}
        onImportFiles={handleImportFiles}
        onImportMubuShare={handleImportMubuShare}
        onCreateNote={handleCreateBlankNote}
      />

      <AiSetupPromptSheet
        open={aiPromptState.open}
        onClose={() => setAiPromptState((prev) => ({ ...prev, open: false }))}
        contextLabel={aiPromptState.contextLabel}
        onStartSetup={() => setGuidedAiOpen(true)}
      />

      <AiProviderSheet
        open={guidedAiOpen}
        onClose={() => setGuidedAiOpen(false)}
        providers={providers}
        onSaveProvider={async (p) => {
          await db.providers.put(p);
          await reloadAll();
        }}
        onSelectActiveProvider={async (id) => {
          const all = await db.providers.toArray();
          await db.providers.bulkPut(
            all.map((item) => ({ ...item, isActive: item.id === id }))
          );
          await reloadAll();
        }}
        todayUsage={todayUsage}
        guided
        onSavedAndReturn={() => setGuidedAiOpen(false)}
      />
      <FloatingProgressRing task={globalTask} onDismiss={() => setGlobalTask(null)} />
    </div>
  );
};
