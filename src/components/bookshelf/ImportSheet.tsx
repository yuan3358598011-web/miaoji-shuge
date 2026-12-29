import React, { useState } from 'react';
import { UploadSimple, FileText, LinkSimple, WarningCircle } from '@phosphor-icons/react';
import type { Book, HighlightDensity } from '../../core/domain/types';
import { parseTagInput } from '../../core/connectors/tags';
import { BottomSheet } from '../ui/BottomSheet';
import { SegmentedControl } from '../ui/SegmentedControl';

interface ImportSheetProps {
  open: boolean;
  onClose: () => void;
  books: Book[];
  targetBookId?: string;
  initialTab?: 'create' | 'files' | 'mubu' | 'obsidian';
  defaultDensity: HighlightDensity;
  onImportFiles: (
    files: File[],
    options: { targetBookId?: string; autoHighlight: boolean; density: HighlightDensity; extraTags?: string[] }
  ) => Promise<void>;
  onImportMubuShare: (
    shareUrl: string,
    options: { targetBookId?: string; extraTags?: string[] }
  ) => Promise<void>;
  onCreateNote?: (options: { title: string; tags: string[]; coverVariant: Book['coverVariant'] }) => Promise<void>;
}

const NOTE_COVER_OPTIONS: Array<{ id: Book['coverVariant']; label: string; color: string }> = [
  { id: 'ivory', label: '素白', color: '#FAF9F5' },
  { id: 'linen', label: '亚麻', color: '#F4F1EA' },
  { id: 'stone', label: '暖灰', color: '#F0F1F2' },
  { id: 'mist', label: '雾青', color: '#EFF3F6' },
  { id: 'slate', label: '炭黑', color: '#252629' },
];

export const ImportSheet: React.FC<ImportSheetProps> = ({
  open,
  onClose,
  books,
  targetBookId,
  initialTab = 'files',
  defaultDensity,
  onImportFiles,
  onImportMubuShare,
  onCreateNote,
}) => {
  const [tab, setTab] = useState<'create' | 'files' | 'mubu' | 'obsidian'>(
    targetBookId ? 'files' : initialTab
  );
  const [selectedBookId, setSelectedBookId] = useState<string>(targetBookId ?? '');
  const [importTags, setImportTags] = useState('');
  const [autoHighlight, setAutoHighlight] = useState(true);
  const [density, setDensity] = useState<HighlightDensity>(defaultDensity);
  const [shareUrl, setShareUrl] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteTags, setNoteTags] = useState('');
  const [noteCover, setNoteCover] = useState<Book['coverVariant']>('ivory');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);

  React.useEffect(() => {
    if (open) {
      setTab(targetBookId ? 'files' : initialTab);
      setSelectedBookId(targetBookId ?? '');
      setImportTags('');
      setError('');
    }
  }, [open, targetBookId, initialTab]);

  const handleCreateSubmit = async () => {
    if (!onCreateNote) return;
    const trimmed = noteTitle.trim();
    if (!trimmed) {
      setError('请先输入笔记书名');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const tags = parseTagInput(noteTags);
      await onCreateNote({ title: trimmed, tags, coverVariant: noteCover });
      setNoteTitle('');
      setNoteTags('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '新建笔记失败');
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setBusy(true);
    try {
      const resolvedTargetId = selectedBookId || targetBookId || undefined;
      const extraTags = !resolvedTargetId ? parseTagInput(importTags) : undefined;
      await onImportFiles(Array.from(fileList), {
        targetBookId: resolvedTargetId,
        autoHighlight,
        density,
        extraTags,
      });
      setImportTags('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '导入失败，请确认文件格式有效');
    } finally {
      setBusy(false);
    }
  };

  const handleMubuPull = async () => {
    setError('');
    setBusy(true);
    try {
      const resolvedTargetId = selectedBookId || targetBookId || undefined;
      const extraTags = !resolvedTargetId ? parseTagInput(importTags) : undefined;
      await onImportMubuShare(shareUrl, {
        targetBookId: resolvedTargetId,
        extraTags,
      });
      setShareUrl('');
      setImportTags('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '幕布拉取失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={targetBookId ? '追加新材料章节' : tab === 'create' ? '从 0 新建笔记' : '导入学习材料'}
    >
      <div className="space-y-5">
        {/* Segmented source selector with sliding active pill */}
        <SegmentedControl
          ariaLabel="新建或导入来源"
          fullWidth
          size="md"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setError('');
          }}
          options={
            targetBookId
              ? [
                  { id: 'files', label: '本地文档' },
                  { id: 'mubu', label: '幕布导入' },
                  { id: 'obsidian', label: 'Obsidian' },
                ]
              : [
                  { id: 'create', label: '新建笔记' },
                  { id: 'files', label: '本地文档' },
                  { id: 'mubu', label: '幕布' },
                  { id: 'obsidian', label: 'Obsidian' },
                ]
          }
        />

        {tab === 'create' && !targetBookId && (
          <div key="create" className="space-y-4 animate-pane-fade">
            <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
              <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
                <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  书名 / 主题
                </label>
                <input
                  type="text"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleCreateSubmit();
                  }}
                  placeholder="例如：社会工作高频考点"
                  className="w-full bg-transparent border-0 outline-none p-0"
                  style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
                />
              </div>
              <div className="px-4 py-3">
                <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  标签（可选，空格或逗号分隔）
                </label>
                <input
                  type="text"
                  value={noteTags}
                  onChange={(e) => setNoteTags(e.target.value)}
                  placeholder="考研 笔记"
                  className="w-full bg-transparent border-0 outline-none p-0"
                  style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
                />
              </div>
            </div>

            <div>
              <div className="mb-2" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                素雅纸质封面
              </div>
              <div className="flex items-center gap-2.5">
                {NOTE_COVER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setNoteCover(opt.id)}
                    className="flex items-center gap-1.5 h-9 px-3 rounded-full border-0 cursor-pointer"
                    style={{
                      fontSize: '13px',
                      background: noteCover === opt.id ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      color: noteCover === opt.id ? 'var(--accent)' : 'var(--ink-primary)',
                      outline: noteCover === opt.id ? '1px solid var(--accent)' : '0.5px solid var(--hairline)',
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ background: opt.color, border: '0.5px solid rgba(0,0,0,0.16)' }}
                    />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreateSubmit()}
              className="w-full h-11 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-50"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
            >
              {busy ? '创建中…' : '创建并开始写作'}
            </button>
          </div>
        )}

        {/* Target book choice */}
        {tab !== 'create' && !targetBookId && books.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="import-target" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
              归档位置
            </label>
            <select
              id="import-target"
              value={selectedBookId}
              onChange={(e) => setSelectedBookId(e.target.value)}
              className="h-9 px-3 rounded-lg bg-transparent text-[14px] outline-none"
              style={{
                border: '0.5px solid var(--hairline)',
                background: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
                maxWidth: '220px',
              }}
            >
              <option value="">新建为独立书目</option>
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  追加至《{b.title}》
                </option>
              ))}
            </select>
          </div>
        )}

        {tab !== 'create' && !targetBookId && !selectedBookId && (
          <div>
            <label
              htmlFor="import-book-tags"
              className="block mb-1.5"
              style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
            >
              书目标签（选填）
            </label>
            <input
              id="import-book-tags"
              type="text"
              value={importTags}
              onChange={(e) => setImportTags(e.target.value)}
              placeholder="如：考研、专业课（空格或逗号分隔）"
              className="w-full h-10 px-3.5 rounded-xl outline-none"
              style={{
                fontSize: '14px',
                border: '0.5px solid var(--hairline)',
                background: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
              }}
            />
          </div>
        )}

        {tab === 'files' && (
          <div key="files" className="space-y-4 animate-pane-fade">
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleFiles(e.dataTransfer.files);
              }}
              className="flex flex-col items-center justify-center py-10 px-4 rounded-2xl cursor-pointer transition-colors"
              style={{
                border: `1.5px dashed ${dragging ? 'var(--accent)' : 'var(--hairline)'}`,
                background: dragging ? 'var(--accent-soft)' : 'var(--bg-subtle)',
              }}
            >
              <UploadSimple size={28} style={{ color: 'var(--accent)' }} />
              <span className="mt-3 font-medium" style={{ fontSize: '15px', color: 'var(--ink-primary)' }}>
                {busy ? '正在离线解析文档…' : '点击选择或拖入文件'}
              </span>
              <span className="mt-1.5 text-center" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                支持 docx、pdf、pptx、epub、md、txt、opml、html
              </span>
              <input
                type="file"
                multiple
                disabled={busy}
                accept=".docx,.pdf,.pptx,.epub,.md,.markdown,.txt,.opml,.xml,.html,.htm"
                className="hidden"
                onChange={(e) => void handleFiles(e.target.files)}
              />
            </label>

            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span style={{ fontSize: '14px', color: 'var(--ink-primary)' }}>
                  导入后自动用本地规则整理并划重点
                </span>
                <input
                  type="checkbox"
                  checked={autoHighlight}
                  onChange={(e) => setAutoHighlight(e.target.checked)}
                  className="w-4 h-4 accent-[var(--accent)]"
                />
              </div>

              {autoHighlight && (
                <div className="flex items-center justify-between gap-3">
                  <span style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>重点密度</span>
                  <div className="flex gap-1.5">
                    {([['low', '精简'], ['medium', '适中'], ['high', '详尽']] as const).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setDensity(val)}
                        className="px-3.5 h-8 rounded-full border-0 cursor-pointer"
                        style={{
                          fontSize: '13px',
                          background: density === val ? 'var(--accent)' : 'var(--bg-subtle)',
                          color: density === val ? 'var(--accent-ink)' : 'var(--ink-secondary)',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'mubu' && (
          <div key="mubu" className="space-y-4 animate-pane-fade">
            <label
              className="flex items-center justify-center gap-2.5 h-12 rounded-xl cursor-pointer font-medium"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
            >
              <FileText size={20} />
              <span>导入幕布导出的 HTML 或 OPML 文件</span>
              <input
                type="file"
                accept=".html,.htm,.opml,.xml"
                disabled={busy}
                className="hidden"
                onChange={(e) => void handleFiles(e.target.files)}
              />
            </label>
            <p className="m-0" style={{ fontSize: '13px', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
              推荐离线方式：幕布 HTML 导出文件里的彩色标记与高亮背景会自动转为「重点」。
            </p>

            <div className="pt-3 space-y-2.5" style={{ borderTop: '0.5px solid var(--hairline)' }}>
              <label className="flex items-center gap-1.5" style={{ fontSize: '14px', color: 'var(--ink-primary)' }}>
                <LinkSimple size={16} />
                <span>通过幕布分享链接拉取（原生端直连 / 网页端需代理）</span>
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={shareUrl}
                  onChange={(e) => setShareUrl(e.target.value)}
                  placeholder="粘贴 https://mubu.com/doc/..."
                  className="flex-1 h-10 px-3 rounded-xl text-[14px] outline-none"
                  style={{
                    background: 'var(--bg-surface)',
                    border: '0.5px solid var(--hairline)',
                    color: 'var(--ink-primary)',
                  }}
                />
                <button
                  type="button"
                  disabled={busy || !shareUrl.trim()}
                  onClick={() => void handleMubuPull()}
                  className="px-4 h-10 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-50"
                  style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '14px' }}
                >
                  拉取
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'obsidian' && (
          <div key="obsidian" className="space-y-4 animate-pane-fade">
            <label
              className="flex items-center justify-center gap-2.5 h-12 rounded-xl cursor-pointer font-medium"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
            >
              <FileText size={20} />
              <span>选择 Obsidian .md 笔记文件</span>
              <input
                type="file"
                multiple
                accept=".md,.markdown"
                disabled={busy}
                className="hidden"
                onChange={(e) => void handleFiles(e.target.files)}
              />
            </label>

            <label
              className="flex items-center justify-center gap-2.5 h-11 rounded-xl cursor-pointer"
              style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '14px' }}
            >
              <span>导入整个 Vault 文件夹</span>
              <input
                type="file"
                multiple
                webkitdirectory=""
                disabled={busy}
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files
                    ? Array.from(e.target.files).filter((f) => /\.(md|markdown)$/i.test(f.name))
                    : [];
                  if (files.length === 0) {
                    setError('所选文件夹内未找到 Markdown 笔记');
                    return;
                  }
                  const dt = new DataTransfer();
                  files.forEach((f) => dt.items.add(f));
                  void handleFiles(dt.files);
                }}
              />
            </label>

            <p className="m-0" style={{ fontSize: '13px', color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
              自动解析 ==高亮文本== 为「重点」，保留二维表格、LaTeX 公式与 #标签；如需桌面端直连，请前往「我的」配置 Local REST API。
            </p>
          </div>
        )}

        {error && (
          <div
            className="flex items-start gap-2 px-3.5 py-2.5 rounded-xl"
            style={{ background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: '13px' }}
          >
            <WarningCircle size={18} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
