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
    <BottomSheet open={open} onClose={onClose} title="本地备份与 WebDAV 同步" detent="full">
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
            本地备份包 (.rembook.zip)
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
            导出时会自动剥离所有 AI 接口密钥与第三方密码，确保备份文件可安全分享或归档。
          </p>
        </div>

        <div>
          <div className="mb-2" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
            WebDAV 无服务器同步（坚果云 / Nextcloud）
          </div>
          <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
            <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                WebDAV 目录地址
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
    <BottomSheet open={open} onClose={onClose} title="官方云同步（预留接口）" detent="half">
      <div className="space-y-4">
        <p className="m-0 leading-relaxed" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
          当前版本为本地优先架构，已预留官方云同步适配器（CloudServerSyncAdapter），支持后续无缝接入自建或官方同步服务。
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
              访问令牌 (Bearer Token)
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
          保存并检测接口契约
        </button>
      </div>
    </BottomSheet>
  );
};

interface PluginHostSheetProps {
  open: boolean;
  onClose: () => void;
}

export const PluginHostSheet: React.FC<PluginHostSheetProps> = ({ open, onClose }) => {
  const plugins = defaultPluginHost.list();

  return (
    <BottomSheet open={open} onClose={onClose} title="插件扩展底座" detent="half">
      <p className="m-0 mb-4 leading-relaxed" style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}>
        双模插件宿主页（PluginHost）已就绪：支持 Web Worker 物理隔离的 sandbox-js 与外部 JSON-RPC 2.0 mcp-http 工具协议，所有插件均无法访问 AI 密钥与本地凭据。
      </p>

      <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
        {plugins.map((plugin, idx) => (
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
                  {plugin.name}
                </span>
              </div>
              <span style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                {plugin.runtime}
              </span>
            </div>
            <p
              className="m-0 mt-1.5 leading-relaxed"
              style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
            >
              {plugin.description}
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
                  {hook}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </BottomSheet>
  );
};
