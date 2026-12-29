import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle,
  Export,
  LinkSimple,
  PlugsConnected,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import type { AppSettings, Book } from '../../core/domain/types';
import { testObsidianLocalRestApi } from '../../core/connectors/obsidianConnector';
import { BottomSheet } from '../ui/BottomSheet';

interface MubuConnectorSheetProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onImportMubuFile: (file: File) => Promise<void>;
  onPullMubuShareUrl: (shareUrl: string) => Promise<void>;
}

export const MubuConnectorSheet: React.FC<MubuConnectorSheetProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onImportMubuFile,
  onPullMubuShareUrl,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [mubuToken, setMubuToken] = useState(settings.mubuToken ?? '');
  const [mubuShareProxy, setMubuShareProxy] = useState(settings.mubuShareProxy ?? '');
  const [shareUrl, setShareUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setMubuToken(settings.mubuToken ?? '');
    setMubuShareProxy(settings.mubuShareProxy ?? '');
    setStatus(null);
  }, [open, settings.mubuToken, settings.mubuShareProxy]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      await onImportMubuFile(file);
      setStatus({ ok: true, text: `已导入幕布文档：${file.name}` });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : '导入失败' });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const handlePullShare = async () => {
    if (!shareUrl.trim()) return;
    setBusy(true);
    setStatus(null);
    try {
      await onUpdateSettings({ mubuToken, mubuShareProxy });
      await onPullMubuShareUrl(shareUrl.trim());
      setStatus({ ok: true, text: '已从幕布分享链接拉取并生成书籍' });
      setShareUrl('');
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : '拉取失败' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async () => {
    await onUpdateSettings({ mubuToken, mubuShareProxy });
    setStatus({ ok: true, text: '幕布连接配置已保存' });
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="导入幕布笔记" detent="half">
      <input
        ref={fileRef}
        type="file"
        accept=".html,.htm,.opml"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="space-y-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="w-full py-3.5 px-4 rounded-2xl border-0 cursor-pointer font-medium flex items-center justify-center gap-2"
          style={{
            fontSize: '15px',
            background: 'var(--accent)',
            color: 'var(--accent-ink)',
          }}
        >
          <UploadSimple size={18} weight="regular" />
          <span>选择幕布导出文件（网页或大纲格式）</span>
        </button>

        <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
          <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
            <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              拉取幕布公开分享链接
            </label>
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={shareUrl}
                onChange={(e) => setShareUrl(e.target.value)}
                placeholder="https://mubu.com/doc/..."
                className="flex-1 min-w-0 bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
              <button
                type="button"
                onClick={handlePullShare}
                disabled={busy || !shareUrl.trim()}
                className="px-3 py-1.5 rounded-lg border-0 cursor-pointer flex items-center gap-1 shrink-0 whitespace-nowrap"
                style={{
                  fontSize: '13px',
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                }}
              >
                <LinkSimple size={15} weight="regular" />
                <span>拉取</span>
              </button>
            </div>
          </div>

          <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
            <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              幕布账号授权码（可选）
            </label>
            <input
              type="password"
              value={mubuToken}
              onChange={(e) => setMubuToken(e.target.value)}
              placeholder="仅读取私有笔记时需要填写"
              className="w-full bg-transparent border-0 outline-none p-0"
              style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
            />
          </div>

          <div className="px-4 py-3">
            <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              分享链接网络中转地址（可选）
            </label>
            <input
              type="url"
              value={mubuShareProxy}
              onChange={(e) => setMubuShareProxy(e.target.value)}
              placeholder="https://your-proxy.example.com"
              className="w-full bg-transparent border-0 outline-none p-0"
              style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
            />
          </div>
        </div>

        {status && (
          <div
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl"
            style={{
              fontSize: '13px',
              background: status.ok ? 'var(--accent-soft)' : 'var(--danger-soft)',
              color: status.ok ? 'var(--accent)' : 'var(--danger)',
            }}
          >
            {status.ok ? <CheckCircle size={18} weight="fill" /> : <WarningCircle size={18} weight="fill" />}
            <span>{status.text}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleSaveConfig}
          className="w-full py-3 rounded-xl border-0 cursor-pointer font-medium"
          style={{
            fontSize: '15px',
            background: 'var(--bg-subtle)',
            color: 'var(--ink-primary)',
          }}
        >
          保存幕布配置
        </button>
      </div>
    </BottomSheet>
  );
};

interface ObsidianConnectorSheetProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  books: Book[];
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onImportObsidianFiles: (files: FileList) => Promise<void>;
  onExportBookToObsidian: (bookId: string) => Promise<void>;
}

export const ObsidianConnectorSheet: React.FC<ObsidianConnectorSheetProps> = ({
  open,
  onClose,
  settings,
  books,
  onUpdateSettings,
  onImportObsidianFiles,
  onExportBookToObsidian,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [restUrl, setRestUrl] = useState(settings.obsidianRestUrl ?? 'http://127.0.0.1:27123');
  const [restKey, setRestKey] = useState(settings.obsidianRestKey ?? '');
  const [selectedBookId, setSelectedBookId] = useState(books[0]?.id ?? '');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRestUrl(settings.obsidianRestUrl ?? 'http://127.0.0.1:27123');
    setRestKey(settings.obsidianRestKey ?? '');
    setSelectedBookId((prev) => (books.some((b) => b.id === prev) ? prev : books[0]?.id ?? ''));
    setStatus(null);
  }, [open, settings.obsidianRestUrl, settings.obsidianRestKey, books]);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setStatus(null);
    try {
      await onImportObsidianFiles(e.target.files);
      setStatus({ ok: true, text: `已导入 ${e.target.files.length} 份 Obsidian 笔记` });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : '导入失败' });
    } finally {
      e.target.value = '';
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    await onUpdateSettings({ obsidianRestUrl: restUrl, obsidianRestKey: restKey });
    const res = await testObsidianLocalRestApi(restUrl, restKey);
    setStatus({ ok: res.ok, text: res.message });
    setTesting(false);
  };

  const handleExport = async () => {
    if (!selectedBookId) return;
    setStatus(null);
    try {
      await onExportBookToObsidian(selectedBookId);
      setStatus({ ok: true, text: '已导出为 Obsidian Markdown 格式' });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : '导出失败' });
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="连接 Obsidian 笔记" detent="full">
      <input
        ref={fileRef}
        type="file"
        accept=".md,.markdown"
        multiple
        className="hidden"
        onChange={handleImport}
      />

      <div className="space-y-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="w-full py-3.5 px-4 rounded-2xl border-0 cursor-pointer font-medium flex items-center justify-center gap-2"
          style={{
            fontSize: '15px',
            background: 'var(--accent)',
            color: 'var(--accent-ink)',
          }}
        >
          <UploadSimple size={18} weight="regular" />
          <span className="whitespace-nowrap">导入 Obsidian 笔记</span>
        </button>

        {books.length > 0 && (
          <div className="rounded-2xl p-4" style={{ background: 'var(--bg-canvas)' }}>
            <div className="mb-2" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              将本书导出为 Markdown 笔记（保留重点标记与复习闪卡）
            </div>
            <div className="flex items-center gap-2">
              <select
                value={selectedBookId}
                onChange={(e) => setSelectedBookId(e.target.value)}
                className="flex-1 min-w-0 rounded-xl px-3 py-2 border-0 outline-none"
                style={{
                  fontSize: '14px',
                  background: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                }}
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExport}
                className="px-3.5 py-2 rounded-xl border-0 cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                style={{
                  fontSize: '14px',
                  background: 'var(--bg-subtle)',
                  color: 'var(--ink-primary)',
                }}
              >
                <Export size={17} weight="regular" />
                <span>导出</span>
              </button>
            </div>
          </div>
        )}

        <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
          <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
            <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              桌面端本地连接地址
            </label>
            <input
              type="url"
              value={restUrl}
              onChange={(e) => setRestUrl(e.target.value)}
              placeholder="http://127.0.0.1:27123"
              className="w-full bg-transparent border-0 outline-none p-0"
              style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
            />
          </div>
          <div className="px-4 py-3">
            <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              本地连接密钥
            </label>
            <input
              type="password"
              value={restKey}
              onChange={(e) => setRestKey(e.target.value)}
              placeholder="在 Obsidian 本地连接插件的设置页中复制"
              className="w-full bg-transparent border-0 outline-none p-0"
              style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
            />
          </div>
        </div>

        {status && (
          <div
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl"
            style={{
              fontSize: '13px',
              background: status.ok ? 'var(--accent-soft)' : 'var(--danger-soft)',
              color: status.ok ? 'var(--accent)' : 'var(--danger)',
            }}
          >
            {status.ok ? <CheckCircle size={18} weight="fill" /> : <WarningCircle size={18} weight="fill" />}
            <span>{status.text}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleTest}
          disabled={testing}
          className="w-full py-3 rounded-xl border-0 cursor-pointer font-medium flex items-center justify-center gap-1.5"
          style={{
            fontSize: '15px',
            background: 'var(--bg-subtle)',
            color: 'var(--ink-primary)',
          }}
        >
          <PlugsConnected size={18} weight="regular" />
          <span>{testing ? '测试中...' : '保存并测试本地连接'}</span>
        </button>
      </div>
    </BottomSheet>
  );
};
