import React, { useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import {
  CaretLeft,
  List,
  Sparkle,
  Eye,
  EyeSlash,
  TextAa,
  HighlighterCircle,
  FilePdf,
  Cards,
  Check,
  WarningCircle,
} from '@phosphor-icons/react';
import type {
  AiProviderConfig,
  AppSettings,
  Book,
  Chapter,
  Highlight,
  HighlightDensity,
  RichBlock,
  SkillPackage,
} from '../../core/domain/types';
import { readBinaryBlob } from '../../core/storage/db';
import { AntiIdleStudyTimer } from '../../core/analytics/studyTelemetry';
import {
  estimateBatchCost,
  type ChapterRunProgress,
} from '../../core/ai/aiPipeline';
import { BottomSheet } from '../ui/BottomSheet';
import { PdfPageSheet } from './PdfPageSheet';

interface ReaderViewProps {
  book: Book;
  chapters: Chapter[];
  highlights: Highlight[];
  settings: AppSettings;
  skills: SkillPackage[];
  activeProvider?: AiProviderConfig;
  initialChapterId?: string;
  initialReciteMode?: boolean;
  onBack: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddManualHighlight: (chapterId: string, blockId: string, text: string, startOffset: number, endOffset: number) => void;
  onRemoveHighlight: (highlightId: string) => void;
  onCreateFlashcardFromText: (chapterId: string, front: string, back: string) => void;
  onRunRuleHighlight: (chapter: Chapter, density: HighlightDensity) => Promise<void>;
  onRunAiOrganize: (
    chapters: Chapter[],
    skill: SkillPackage,
    onProgress: (states: ChapterRunProgress[]) => void
  ) => Promise<{ haltedByFuse: boolean; totalTokensUsed: number; totalCachedTokens: number }>;
  onRecordStudySeconds: (bookId: string, mode: 'recite', seconds: number) => void;
}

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
          className="max-w-full mx-auto rounded-xl block transition-all duration-200"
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
  onBack,
  onUpdateSettings,
  onAddManualHighlight,
  onRemoveHighlight,
  onCreateFlashcardFromText,
  onRunRuleHighlight,
  onRunAiOrganize,
  onRecordStudySeconds,
}) => {
  const sortedChapters = useMemo(() => [...chapters].sort((a, b) => a.order - b.order), [chapters]);
  const [chapterId, setChapterId] = useState(initialChapterId ?? sortedChapters[0]?.id ?? '');
  const activeChapter = sortedChapters.find((c) => c.id === chapterId) ?? sortedChapters[0];

  const [viewMode, setViewMode] = useState<'source' | 'note' | 'split'>('source');
  const [reciteMode, setReciteMode] = useState(initialReciteMode);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [maskedCells, setMaskedCells] = useState<Set<string>>(new Set());
  const [chromeVisible, setChromeVisible] = useState(true);
  const [tocOpen, setTocOpen] = useState(false);
  const [typoOpen, setTypoOpen] = useState(false);
  const [aiSheetOpen, setAiSheetOpen] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);

  const [selectedSkillId, setSelectedSkillId] = useState(settings.activeSkillId || skills[0]?.id || '');
  const [runScope, setRunScope] = useState<'chapter' | 'book'>('chapter');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiStates, setAiStates] = useState<ChapterRunProgress[]>([]);
  const [aiNotice, setAiNotice] = useState('');

  // Floating selection helper for manual highlighting
  const [pendingSelection, setPendingSelection] = useState<{
    blockId: string;
    text: string;
    startOffset: number;
    endOffset: number;
  } | null>(null);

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

  const chapterHighlights = useMemo(
    () => highlights.filter((h) => h.chapterId === activeChapter?.id),
    [highlights, activeChapter?.id]
  );

  const selectedSkill = skills.find((s) => s.id === selectedSkillId) ?? skills[0];
  const targetAiChapters = runScope === 'book' ? sortedChapters : activeChapter ? [activeChapter] : [];
  const costEstimate = useMemo(() => {
    if (!activeProvider || !selectedSkill || targetAiChapters.length === 0) return null;
    return estimateBatchCost(targetAiChapters, selectedSkill, activeProvider);
  }, [activeProvider, selectedSkill, targetAiChapters]);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderHighlightedText = (blockId: string, text: string): React.ReactNode => {
    const hls = chapterHighlights
      .filter((h) => h.blockId === blockId && h.startOffset >= 0 && h.endOffset <= text.length && h.endOffset > h.startOffset)
      .sort((a, b) => a.startOffset - b.startOffset);

    if (hls.length === 0) return text;
    const nodes: React.ReactNode[] = [];
    let cursor = 0;

    for (const h of hls) {
      if (h.startOffset < cursor) continue;
      if (h.startOffset > cursor) {
        nodes.push(text.slice(cursor, h.startOffset));
      }
      const isMasked = reciteMode && !revealedIds.has(h.id);
      nodes.push(
        <button
          key={h.id}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (reciteMode) {
              toggleReveal(h.id);
            } else if (window.confirm('移除这条重点？')) {
              onRemoveHighlight(h.id);
            }
          }}
          className="inline border-0 px-1 py-0.5 mx-0.5 rounded-[5px] cursor-pointer transition-all duration-200 align-baseline text-left"
          style={
            isMasked
              ? {
                  background: 'var(--cloze-bg)',
                  border: '0.5px solid var(--cloze-border)',
                  color: 'transparent',
                  textShadow: 'none',
                  userSelect: 'none',
                }
              : {
                  background: 'var(--highlight-bg)',
                  borderBottom: '1.5px solid var(--highlight-line)',
                  color: 'var(--ink-primary)',
                }
          }
          title={reciteMode ? '点击显隐答案' : '点击移除重点'}
        >
          {text.slice(h.startOffset, h.endOffset)}
        </button>
      );
      cursor = h.endOffset;
    }
    if (cursor < text.length) nodes.push(text.slice(cursor));
    return nodes;
  };

  const handleParagraphMouseUp = (blockId: string, fullText: string) => {
    if (reciteMode) return;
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
    });
  };

  const renderBlock = (blk: RichBlock) => {
    if (blk.type === 'heading') {
      const sizes = { 1: 24, 2: 20, 3: 17, 4: 16 };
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
    if (blk.type === 'table') {
      return (
        <div key={blk.id} className="my-5 overflow-x-auto rounded-xl" style={{ border: '0.5px solid var(--hairline)' }}>
          <table className="w-full border-collapse" style={{ fontSize: '14px' }}>
            <thead>
              <tr style={{ background: 'var(--bg-subtle)' }}>
                {blk.headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="px-3 py-2.5 text-left font-semibold whitespace-nowrap"
                    style={{ borderBottom: '0.5px solid var(--hairline)' }}
                  >
                    {h}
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
                        className={`px-3 py-2.5 ${reciteMode ? 'cursor-pointer' : ''}`}
                        style={{
                          color: cellMasked ? 'transparent' : 'var(--ink-primary)',
                          background: cellMasked ? 'var(--cloze-bg)' : 'transparent',
                        }}
                      >
                        {cell}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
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
        <div className="py-16 text-center">
          <p className="m-0 mb-4" style={{ fontSize: '15px', color: 'var(--ink-secondary)' }}>
            本节还没有生成整理笔记
          </p>
          <button
            type="button"
            onClick={() => activeChapter && void onRunRuleHighlight(activeChapter, settings.highlightDensity)}
            className="h-10 px-5 rounded-full border-0 cursor-pointer font-medium"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '14px' }}
          >
            立即用本地规则生成
          </button>
        </div>
      );
    }
    return (
      <div className="space-y-3" style={{ lineHeight: 1.85 }}>
        {md.split('\n').map((line, i) => {
          const t = line.trim();
          if (!t) return null;
          if (t.startsWith('### ')) {
            return <h4 key={i} className="mt-5 mb-1.5 font-semibold" style={{ fontSize: '17px' }}>{t.slice(4)}</h4>;
          }
          if (t.startsWith('## ')) {
            return <h3 key={i} className="mt-6 mb-2 font-semibold" style={{ fontSize: '20px' }}>{t.slice(3)}</h3>;
          }
          if (t.startsWith('- ')) {
            return (
              <div key={i} className="flex items-start gap-2.5 pl-1">
                <span className="mt-2.5 w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--accent)' }} />
                <span>{t.slice(2).replace(/\*\*/g, '')}</span>
              </div>
            );
          }
          return <p key={i} className="my-2">{t.replace(/\*\*/g, '')}</p>;
        })}
      </div>
    );
  };

  return (
    <div className="min-h-screen relative" style={{ background: 'var(--bg-canvas)' }}>
      {/* Floating top translucent reader bar */}
      <header
        className={`fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-2 px-4 pt-safe pb-2.5 transition-transform duration-250 ${
          chromeVisible ? 'translate-y-0' : '-translate-y-full'
        }`}
        style={{
          background: 'var(--bg-glass)',
          backdropFilter: 'blur(24px) saturate(180%)',
          borderBottom: '0.5px solid var(--hairline)',
        }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label="返回书架"
          className="w-9 h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer shrink-0"
          style={{ color: 'var(--ink-primary)' }}
        >
          <CaretLeft size={22} />
        </button>

        {/* Source / Structured Note segmented pill */}
        <div
          className="flex p-0.5 rounded-full"
          style={{ background: 'var(--bg-subtle)' }}
        >
          {[
            { id: 'source', label: '原文' },
            { id: 'note', label: '整理笔记' },
            { id: 'split', label: '双栏', desktopOnly: true },
          ].map((item) => {
            const active = viewMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setViewMode(item.id as 'source' | 'note' | 'split')}
                className={`${item.desktopOnly ? 'hidden lg:inline-flex' : 'inline-flex'} items-center px-3.5 h-8 rounded-full border-0 cursor-pointer`}
                style={{
                  fontSize: '13px',
                  fontWeight: active ? 600 : 400,
                  background: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {book.primaryFormat === 'pdf' && book.sourceBlobIds[0] && (
            <button
              type="button"
              onClick={() => setPdfOpen(true)}
              aria-label="对照原页"
              title="对照原页"
              className="w-9 h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <FilePdf size={20} />
            </button>
          )}
          <button
            type="button"
            onClick={() => setTypoOpen(true)}
            aria-label="字体与排版"
            className="w-9 h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <TextAa size={20} />
          </button>
          <button
            type="button"
            onClick={() => setTocOpen(true)}
            aria-label="目录"
            className="w-9 h-9 rounded-full flex items-center justify-center border-0 bg-transparent cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <List size={20} />
          </button>
        </div>
      </header>

      {/* Main distraction-free reading surface */}
      <main
        onClick={() => {
          const sel = window.getSelection()?.toString().trim();
          if (!sel) setChromeVisible((v) => !v);
        }}
        className={`mx-auto px-6 pt-20 pb-32 ${
          viewMode === 'split' ? 'max-w-[1160px]' : 'max-w-[700px]'
        } ${settings.readerFontFamily === 'serif' ? 'font-serif-editorial' : ''}`}
        style={{ fontSize: `${settings.readerFontSize}px`, color: 'var(--ink-primary)' }}
      >
        {reciteMode && (
          <div
            className="mb-6 flex items-center justify-between px-4 py-2 rounded-full tabular-nums"
            style={{ background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: '13px', fontFamily: 'var(--font-sans)' }}
          >
            <span>整书通背中，点击遮罩显隐答案</span>
            <span>{Math.floor(elapsedSec / 60)}:{String(elapsedSec % 60).padStart(2, '0')}</span>
          </div>
        )}

        {activeChapter && (
          <div className={viewMode === 'split' ? 'grid grid-cols-1 lg:grid-cols-2 gap-10' : ''}>
            {(viewMode === 'source' || viewMode === 'split') && (
              <article className="min-w-0">
                <h1 className="mt-2 mb-6 font-bold leading-snug" style={{ fontSize: '24px' }}>
                  {activeChapter.title}
                </h1>
                {activeChapter.blocks.map(renderBlock)}
              </article>
            )}

            {(viewMode === 'note' || viewMode === 'split') && (
              <aside
                className="min-w-0"
                style={viewMode === 'split' ? { borderLeft: '0.5px solid var(--hairline)', paddingLeft: '32px' } : undefined}
              >
                <div className="mb-4 font-sans" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  整理笔记
                </div>
                {renderStructuredNote(activeChapter.structuredNoteMd)}
              </aside>
            )}
          </div>
        )}
      </main>

      {/* Text selection floating highlight toolbar */}
      {pendingSelection && activeChapter && (
        <div
          className="liquid-glass fixed left-1/2 -translate-x-1/2 bottom-24 z-40 flex items-center gap-1 p-1.5 rounded-full"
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
              onCreateFlashcardFromText(
                activeChapter.id,
                `请解释：${pendingSelection.text}`,
                pendingSelection.text
              );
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

      {/* Floating bottom Apple Maps reader control pill */}
      <div
        className={`fixed inset-x-0 bottom-0 z-30 flex items-center justify-center px-4 pb-safe pointer-events-none transition-transform duration-250 ${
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
            <button
              type="button"
              onClick={() => {
                if (revealedIds.size >= chapterHighlights.length) {
                  setRevealedIds(new Set());
                } else {
                  setRevealedIds(new Set(chapterHighlights.map((h) => h.id)));
                }
              }}
              className="px-3 h-10 rounded-full border-0 bg-transparent cursor-pointer"
              style={{ color: 'var(--ink-secondary)', fontSize: '13px' }}
            >
              {revealedIds.size >= chapterHighlights.length ? '全部遮住' : '全部显示'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setAiNotice('');
              setAiSheetOpen(true);
            }}
            className="flex items-center gap-1.5 px-3.5 h-10 rounded-full border-0 bg-transparent cursor-pointer"
            style={{ color: 'var(--accent)', fontSize: '14px', fontWeight: 500 }}
          >
            <Sparkle size={18} weight="fill" />
            <span>整理重点</span>
          </button>
        </div>
      </div>

      {/* TOC Bottom Sheet */}
      <BottomSheet open={tocOpen} onClose={() => setTocOpen(false)} title="目录">
        <div className="space-y-0.5">
          {sortedChapters.map((ch) => {
            const active = ch.id === activeChapter?.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setChapterId(ch.id);
                  setTocOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-3.5 bg-transparent border-0 text-left cursor-pointer"
                style={{
                  borderBottom: '0.5px solid var(--hairline)',
                  color: active ? 'var(--accent)' : 'var(--ink-primary)',
                  fontSize: '15px',
                  fontWeight: active ? 600 : 400,
                }}
              >
                <span className="truncate">{ch.title}</span>
                {active && <Check size={18} />}
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Typography Bottom Sheet */}
      <BottomSheet open={typoOpen} onClose={() => setTypoOpen(false)} title="阅读排版">
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <span style={{ fontSize: '15px' }}>正文字体</span>
            <div className="flex p-1 rounded-full" style={{ background: 'var(--bg-subtle)' }}>
              {([['serif', '衬线宋体'], ['sans', '无衬线黑体']] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onUpdateSettings({ readerFontFamily: val })}
                  className="px-4 h-8 rounded-full border-0 cursor-pointer"
                  style={{
                    fontSize: '13px',
                    background: settings.readerFontFamily === val ? 'var(--bg-surface)' : 'transparent',
                    color: settings.readerFontFamily === val ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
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
              onClick={async () => {
                if (!activeChapter) return;
                await onRunRuleHighlight(activeChapter, settings.highlightDensity);
                setAiNotice('已完成本地规则整理与划重点');
              }}
              className="w-full h-11 rounded-xl border-0 cursor-pointer font-medium"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '15px' }}
            >
              重新运行本节本地划重点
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

            <div className="flex items-center justify-between gap-3">
              <span style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>处理范围</span>
              <div className="flex gap-1.5">
                {([['chapter', '仅当前章'], ['book', `整本书 (${sortedChapters.length}章)`]] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setRunScope(val)}
                    className="px-3.5 h-8 rounded-full border-0 cursor-pointer"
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

            <button
              type="button"
              disabled={aiBusy || !activeProvider?.apiKey && activeProvider?.id !== 'ollama'}
              onClick={async () => {
                if (!selectedSkill || targetAiChapters.length === 0) return;
                setAiBusy(true);
                setAiNotice('');
                try {
                  const res = await onRunAiOrganize(targetAiChapters, selectedSkill, setAiStates);
                  setAiNotice(
                    res.haltedByFuse
                      ? '已触发预算熔断保护，任务已安全停止'
                      : `处理完成，共消耗 ${res.totalTokensUsed.toLocaleString()} tokens（缓存命中 ${res.totalCachedTokens.toLocaleString()}）`
                  );
                } finally {
                  setAiBusy(false);
                }
              }}
              className="w-full h-11 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-45"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
            >
              {aiBusy ? '正在按章节队列处理…' : activeProvider?.apiKey || activeProvider?.id === 'ollama' ? '开始 AI 整理与制卡' : '请先在「我的」配置 API Key'}
            </button>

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

      <PdfPageSheet
        open={pdfOpen}
        onClose={() => setPdfOpen(false)}
        blobId={book.sourceBlobIds[0]}
        initialPage={activeChapter?.pdfPageRange?.[0] ?? 1}
      />
    </div>
  );
};
