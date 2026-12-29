import React, { useState } from 'react';
import {
  BookOpenText,
  Cloud,
  Cpu,
  Database,
  HardDrives,
  Palette,
  PuzzlePiece,
  Sliders,
} from '@phosphor-icons/react';
import type {
  AiProviderConfig,
  AiUsageLedger,
  AppSettings,
  Book,
  SkillPackage,
  ThemeId,
} from '../../core/domain/types';
import { SettingsGroup, SettingsRow } from './SettingsRows';
import { AiProviderSheet } from './AiProviderSheet';
import { SkillWorkshopSheet } from './SkillWorkshopSheet';
import { MubuConnectorSheet, ObsidianConnectorSheet } from './ConnectorSheets';
import {
  BackupSyncSheet,
  CloudSyncSheet,
  PluginHostSheet,
} from './SyncAndPluginSheets';

export interface SettingsPageProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void> | void;
  providers: AiProviderConfig[];
  onSaveProvider: (provider: AiProviderConfig) => Promise<void> | void;
  onSelectActiveProvider: (providerId: string) => Promise<void> | void;
  todayUsage: AiUsageLedger | null;
  skills: SkillPackage[];
  onSaveSkill: (skill: SkillPackage) => Promise<void> | void;
  onDeleteSkill: (skillId: string) => Promise<void> | void;
  books: Book[];
  onImportMubuFile: (file: File) => Promise<void>;
  onPullMubuShareUrl: (shareUrl: string) => Promise<void>;
  onImportObsidianFiles: (files: FileList) => Promise<void>;
  onExportBookToObsidian: (bookId: string) => Promise<void>;
  onExportBackupArchive: () => Promise<void>;
  onImportBackupArchive: (file: File) => Promise<void>;
  onTestWebDav: () => Promise<{ ok: boolean; message: string }>;
  onPushWebDav: () => Promise<{ ok: boolean; message: string }>;
  onPullWebDav: () => Promise<{ ok: boolean; message: string }>;
}

const THEME_OPTIONS: Array<{ id: ThemeId; label: string; swatch: string }> = [
  { id: 'weread-ivory', label: '素白黛青', swatch: '#1e5e55' },
  { id: 'maps-mist', label: '雾银钴蓝', swatch: '#1a73e8' },
  { id: 'apple-obsidian', label: '暗夜翡翠', swatch: '#30d158' },
  { id: 'lychee-porcelain', label: '荔枝绯印', swatch: '#9e3b33' },
];

type ActiveSheet =
  | null
  | 'ai'
  | 'skills'
  | 'mubu'
  | 'obsidian'
  | 'backup'
  | 'cloud'
  | 'plugins';

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onUpdateSettings,
  providers,
  onSaveProvider,
  onSelectActiveProvider,
  todayUsage,
  skills,
  onSaveSkill,
  onDeleteSkill,
  books,
  onImportMubuFile,
  onPullMubuShareUrl,
  onImportObsidianFiles,
  onExportBookToObsidian,
  onExportBackupArchive,
  onImportBackupArchive,
  onTestWebDav,
  onPushWebDav,
  onPullWebDav,
}) => {
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);

  const activeProvider = providers.find((p) => p.isActive) ?? providers[0];
  const activeSkill = skills.find((s) => s.id === settings.activeSkillId) ?? skills[0];

  const inputTokens = todayUsage?.inputTokens ?? 0;
  const cachedTokens = todayUsage?.cachedInputTokens ?? 0;
  const hitRatePct = inputTokens > 0 ? Math.round((cachedTokens / inputTokens) * 100) : 0;
  const usageSummary = todayUsage
    ? `${todayUsage.requests} 次请求，缓存 ${hitRatePct}%，¥${todayUsage.estimatedCostCny.toFixed(3)}`
    : '今日暂无调用';

  return (
    <div className="mx-auto w-full px-4 pt-safe pb-28" style={{ maxWidth: '720px' }}>
      <header className="mb-6 pt-2 px-1">
        <h1
          className="m-0 font-bold tracking-tight"
          style={{ fontSize: '28px', letterSpacing: '-0.02em', color: 'var(--ink-primary)' }}
        >
          我的
        </h1>
      </header>

      {/* 1. AI 模型与预算保护 */}
      <div className="animate-choreo-item" style={{ animationDelay: '180ms' }}>
        <SettingsGroup
          title="AI 模型与预算保护"
          footer="默认开启每日预算上限与智能缓存省钱保护，避免意外超额扣费。"
        >
          <SettingsRow
            icon={<Cpu size={20} weight="regular" />}
            title="模型接口与每日预算"
            subtitle={usageSummary}
            value={activeProvider ? `${activeProvider.name}` : '未配置'}
            onClick={() => setActiveSheet('ai')}
            showDivider={false}
          />
        </SettingsGroup>
      </div>

      {/* 2. 整理技能包 */}
      <div className="animate-choreo-item" style={{ animationDelay: '270ms' }}>
        <SettingsGroup title="整理技能包">
          <SettingsRow
            icon={<Sliders size={20} weight="regular" />}
            title="当前默认技能包"
            subtitle="已内置多套开源学习与制卡规范"
            value={activeSkill?.name ?? '未选择'}
            onClick={() => setActiveSheet('skills')}
            showDivider={false}
          />
        </SettingsGroup>
      </div>

      {/* 3. 外部笔记导入与连接 */}
      <div className="animate-choreo-item" style={{ animationDelay: '360ms' }}>
        <SettingsGroup title="外部笔记连接">
          <SettingsRow
            icon={<BookOpenText size={20} weight="regular" />}
            title="幕布"
            subtitle="导入 .html / .opml 文件或拉取公开分享链接"
            onClick={() => setActiveSheet('mubu')}
          />
          <SettingsRow
            icon={<Database size={20} weight="regular" />}
            title="Obsidian"
            subtitle="导入本地 Markdown 笔记、回写重点或连接桌面端"
            onClick={() => setActiveSheet('obsidian')}
            showDivider={false}
          />
        </SettingsGroup>
      </div>

      {/* 4. 同步与备份 */}
      <div className="animate-choreo-item" style={{ animationDelay: '450ms' }}>
        <SettingsGroup title="同步与备份">
          <SettingsRow
            icon={<HardDrives size={20} weight="regular" />}
            title="本地备份与网盘同步"
            subtitle="导出本地备份包（自动移除密钥）或同步至坚果云"
            onClick={() => setActiveSheet('backup')}
          />
          <SettingsRow
            icon={<Cloud size={20} weight="regular" />}
            title="官方云同步"
            subtitle="多端自动同步服务（即将上线）"
            onClick={() => setActiveSheet('cloud')}
            showDivider={false}
          />
        </SettingsGroup>
      </div>

      {/* 5. 外观主题与扩展 */}
      <div className="animate-choreo-item" style={{ animationDelay: '540ms' }}>
        <SettingsGroup title="外观主题与扩展">
          <div
            className="px-4 py-3.5"
            style={{ borderBottom: '0.5px solid var(--hairline)' }}
          >
            <div className="flex items-center gap-3 mb-3">
              <Palette size={20} weight="regular" style={{ color: 'var(--ink-secondary)' }} />
              <span className="font-medium" style={{ fontSize: '15px' }}>
                界面主题
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {THEME_OPTIONS.map((theme) => {
                const active = settings.theme === theme.id;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        theme: theme.id,
                        ...(settings.followSystemDark ? { followSystemDark: false } : {}),
                      })
                    }
                    className="px-3 py-2.5 rounded-xl border-0 cursor-pointer flex items-center gap-2 transition-colors"
                    style={{
                      fontSize: '13px',
                      background: active ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      color: active ? 'var(--accent)' : 'var(--ink-primary)',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ background: theme.swatch }}
                    />
                    <span className="truncate">{theme.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <SettingsRow
            title="跟随系统深色模式"
            subtitle="系统切换深色时自动切至暗夜翡翠（手动选主题后自动关闭）"
            rightElement={
              <button
                type="button"
                role="switch"
                aria-label="跟随系统深色模式"
                aria-checked={settings.followSystemDark}
                onClick={() => onUpdateSettings({ followSystemDark: !settings.followSystemDark })}
                className="no-press-scale relative w-12 h-7 rounded-full border-0 cursor-pointer p-0.5 transition-colors flex items-center shrink-0"
                style={{
                  background: settings.followSystemDark ? 'var(--accent)' : 'var(--bg-subtle)',
                }}
              >
                <span
                  className="w-6 h-6 rounded-full block shadow-sm"
                  style={{
                    background: '#ffffff',
                    transform: `translateX(${settings.followSystemDark ? 20 : 0}px)`,
                    transition: 'transform 380ms var(--ease-spring)',
                  }}
                />
              </button>
            }
          />

          <SettingsRow
            icon={<PuzzlePiece size={20} weight="regular" />}
            title="扩展插件"
            subtitle="管理本地与外部扩展能力"
            onClick={() => setActiveSheet('plugins')}
            showDivider={false}
          />
        </SettingsGroup>
      </div>

      {/* Secondary BottomSheets */}
      <AiProviderSheet
        open={activeSheet === 'ai'}
        onClose={() => setActiveSheet(null)}
        providers={providers}
        onSaveProvider={onSaveProvider}
        onSelectActiveProvider={onSelectActiveProvider}
        todayUsage={todayUsage}
      />

      <SkillWorkshopSheet
        open={activeSheet === 'skills'}
        onClose={() => setActiveSheet(null)}
        skills={skills}
        activeSkillId={settings.activeSkillId}
        onSelectActiveSkill={(skillId) => onUpdateSettings({ activeSkillId: skillId })}
        onSaveSkill={onSaveSkill}
        onDeleteSkill={onDeleteSkill}
      />

      <MubuConnectorSheet
        open={activeSheet === 'mubu'}
        onClose={() => setActiveSheet(null)}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onImportMubuFile={onImportMubuFile}
        onPullMubuShareUrl={onPullMubuShareUrl}
      />

      <ObsidianConnectorSheet
        open={activeSheet === 'obsidian'}
        onClose={() => setActiveSheet(null)}
        settings={settings}
        books={books}
        onUpdateSettings={onUpdateSettings}
        onImportObsidianFiles={onImportObsidianFiles}
        onExportBookToObsidian={onExportBookToObsidian}
      />

      <BackupSyncSheet
        open={activeSheet === 'backup'}
        onClose={() => setActiveSheet(null)}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onExportBackupArchive={onExportBackupArchive}
        onImportBackupArchive={onImportBackupArchive}
        onTestWebDav={onTestWebDav}
        onPushWebDav={onPushWebDav}
        onPullWebDav={onPullWebDav}
      />

      <CloudSyncSheet
        open={activeSheet === 'cloud'}
        onClose={() => setActiveSheet(null)}
        settings={settings}
        onUpdateSettings={onUpdateSettings}
      />

      <PluginHostSheet
        open={activeSheet === 'plugins'}
        onClose={() => setActiveSheet(null)}
      />
    </div>
  );
};
