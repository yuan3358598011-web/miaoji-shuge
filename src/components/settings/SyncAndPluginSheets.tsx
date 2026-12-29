import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle,
  CloudArrowDown,
  CloudArrowUp,
  DownloadSimple,
  PlugsConnected,
  PuzzlePiece,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import type { AppSettings } from '../../core/domain/types';
import { CloudServerSyncAdapter } from '../../core/sync/syncTransport';
import { defaultPluginHost } from '../../core/plugins/pluginHost';
import { BottomSheet } from '../ui/BottomSheet';

interface BackupSyncSheetProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  onExportBackupArchive: () => Promise<void>;
  onImportBackupArchive: (file: File) => Promise<void>;
  onTestWebDav: () => Promise<{ ok: boolean; message: string }>;
  onPushWebDav: () => Promise<{ ok: boolean; message: string }>;
  onPullWebDav: () => Promise<{ ok: boolean; message: string }>;
}

export const BackupSyncSheet: React.FC<BackupSyncSheetProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
  onExportBackupArchive,
  onImportBackupArchive,
  onTestWebDav,
  onPushWebDav,
  onPullWebDav,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [webdavUrl, setWebdavUrl] = useState(settings.webdavUrl ?? '');
  const [webdavUser, setWebdavUser] = useState(settings.webdavUser ?? '');
  const [webdavPassword, setWebdavPassword] = useState(settings.webdavPassword ?? '');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setWebdavUrl(settings.webdavUrl ?? '');
    setWebdavUser(settings.webdavUser ?? '');
    setWebdavPassword(settings.webdavPassword ?? '');
    setStatus(null);
  }, [open, settings.webdavUrl, settings.webdavUser, settings.webdavPassword]);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      await onImportBackupArchive(file);
      setStatus({ ok: true, text: `已恢复备份包：${file.name}` });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : '导入备份包失败' });
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };

  const saveWebDav = async () => {
    await onUpdateSettings({ webdavUrl, webdavUser, webdavPassword });
  };

  const runWebDavAction = async (fn: () => Promise<{ ok: boolean; message: string }>) => {
    setBusy(true);
    setStatus(null);
    try {
      await saveWebDav();
      const res = await fn();
      setStatus({ ok: res.ok, text: res.message });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'WebDAV 操作失败' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="本地备份与网盘同步" detent="full">
      <input
        ref={fileRef}
        type="file"
        accept=".zip,.rembook.zip"
        className="hidden"
        onChange={handleImportFile}
      />

      <div className="space-y-5">
        <div>
          <div className="mb-2" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
            本地备份包（压缩归档）
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExportBackupArchive}
              disabled={busy}
              className="flex-1 py-3 rounded-xl border-0 cursor-pointer font-medium flex items-center justify-center gap-1.5"
              style={{
                fontSize: '15px',
                background: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              <DownloadSimple size={18} weight="regular" />
              <span>导出备份包</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy}
              className="flex-1 py-3 rounded-xl border-0 cursor-pointer font-medium flex items-center justify-center gap-1.5"
              style={{
                fontSize: '15px',
                background: 'var(--bg-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              <UploadSimple size={18} weight="regular" />
              <span>导入恢复</span>
            </button>
          </div>
          <p className="m-0 mt-2" style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>
            导出时会自动移除所有模型密钥与第三方账号密码，确保备份文件可安全分享或保存。
          </p>
        </div>

        <div>
          <div className="mb-2" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
            网盘同步（坚果云 / Nextcloud 等）
          </div>
          <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
            <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                网盘同步目录地址
              </label>
              <input
                type="url"
                value={webdavUrl}
                onChange={(e) => setWebdavUrl(e.target.value)}
                placeholder="https://dav.jianguoyun.com/dav/MiaojiShuge"
                className="w-full bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>
            <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                账号
              </label>
              <input
                type="text"
                value={webdavUser}
                onChange={(e) => setWebdavUser(e.target.value)}
                placeholder="邮箱或用户名"
                className="w-full bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>
            <div className="px-4 py-3">
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                应用专用密码
              </label>
              <input
                type="password"
                value={webdavPassword}
                onChange={(e) => setWebdavPassword(e.target.value)}
                placeholder="建议使用应用独立授权码"
                className="w-full bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 mt-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => runWebDavAction(onTestWebDav)}
              className="py-2.5 rounded-xl border-0 cursor-pointer flex items-center justify-center gap-1"
              style={{ fontSize: '14px', background: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
            >
              <PlugsConnected size={16} weight="regular" />
              <span>测试</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runWebDavAction(onPushWebDav)}
              className="py-2.5 rounded-xl border-0 cursor-pointer flex items-center justify-center gap-1"
              style={{ fontSize: '14px', background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <CloudArrowUp size={16} weight="regular" />
              <span>上传</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runWebDavAction(onPullWebDav)}
              className="py-2.5 rounded-xl border-0 cursor-pointer flex items-center justify-center gap-1"
              style={{ fontSize: '14px', background: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
            >
              <CloudArrowDown size={16} weight="regular" />
              <span>拉取</span>
            </button>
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
      </div>
    </BottomSheet>
  );
};

interface CloudSyncSheetProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
}

export const CloudSyncSheet: React.FC<CloudSyncSheetProps> = ({
  open,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  const [url, setUrl] = useState(settings.cloudServerUrl ?? '');
  const [token, setToken] = useState(settings.cloudServerToken ?? '');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setUrl(settings.cloudServerUrl ?? '');
    setToken(settings.cloudServerToken ?? '');
    setStatus(null);
  }, [open, settings.cloudServerUrl, settings.cloudServerToken]);

  const handleTest = async () => {
    await onUpdateSettings({ cloudServerUrl: url, cloudServerToken: token });
    const adapter = new CloudServerSyncAdapter(url, token);
    const res = await adapter.testConnection();
    setStatus({ ok: res.ok, text: res.message });
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="官方云同步" detent="half">
      <div className="space-y-4">
        <p className="m-0 leading-relaxed" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
          所有教材与笔记默认安全保存在当前设备中。填写同步地址后，可在多台手机与电脑间自动同步阅读进度和复习记录。
        </p>

        <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
          <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
            <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              同步服务器地址
            </label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://sync.example.com"
              className="w-full bg-transparent border-0 outline-none p-0"
              style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
            />
          </div>
          <div className="px-4 py-3">
            <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              账号授权口令
            </label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="可选"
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
          className="w-full py-3 rounded-xl border-0 cursor-pointer font-medium"
          style={{
            fontSize: '15px',
            background: 'var(--bg-subtle)',
            color: 'var(--ink-primary)',
          }}
        >
          保存并测试连接
        </button>
      </div>
    </BottomSheet>
  );
};

interface PluginHostSheetProps {
  open: boolean;
  onClose: () => void;
}

const RUNTIME_LABELS: Record<string, string> = {
  'sandbox-js': '本机隔离运行',
  'mcp-http': '外部工具连接',
};

const HOOK_LABELS: Record<string, string> = {
  onParseFile: '解析资料',
  onExtractHighlights: '提取重点',
  onSyncConnector: '同步外部笔记',
  onExport: '导出文档',
};

const PLUGIN_FRIENDLY_COPY: Record<string, { name: string; description: string }> = {
  'builtin-slot-sandbox-js': {
    name: '本机扩展工具',
    description: '在独立隔离环境中运行本地扩展脚本（例如扫描版文字识别），离线可用且无法读取你的密钥。',
  },
  'builtin-slot-mcp-http': {
    name: '外部辅助服务连接',
    description: '可连接电脑本机或云端的辅助工具，协助完成文档识别、笔记整理与跨软件同步。',
  },
};

export const PluginHostSheet: React.FC<PluginHostSheetProps> = ({ open, onClose }) => {
  const plugins = defaultPluginHost.list();

  return (
    <BottomSheet open={open} onClose={onClose} title="扩展插件" detent="half">
      <p className="m-0 mb-4 leading-relaxed" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
        用于扩展文档识别、划重点和外部笔记导入能力。所有扩展均在受限保护下运行，无法访问你的模型密钥与账号密码。
      </p>

      <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
        {plugins.map((plugin, idx) => {
          const friendly = PLUGIN_FRIENDLY_COPY[plugin.id];
          return (
            <div
              key={plugin.id}
              className="px-4 py-3.5"
              style={{
                borderBottom: idx < plugins.length - 1 ? '0.5px solid var(--hairline)' : 'none',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <PuzzlePiece size={18} weight="regular" style={{ color: 'var(--accent)' }} />
                  <span className="font-medium truncate" style={{ fontSize: '15px' }}>
                    {friendly?.name ?? plugin.name}
                  </span>
                </div>
                <span className="shrink-0" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  {RUNTIME_LABELS[plugin.runtime] ?? plugin.runtime}
                </span>
              </div>
              <p
                className="m-0 mt-1.5 leading-relaxed"
                style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
              >
                {friendly?.description ?? plugin.description}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {plugin.hooks.map((hook) => (
                  <span
                    key={hook}
                    className="px-2.5 py-0.5 rounded-full"
                    style={{
                      fontSize: '13px',
                      background: 'var(--bg-subtle)',
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {HOOK_LABELS[hook] ?? hook}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </BottomSheet>
  );
};
