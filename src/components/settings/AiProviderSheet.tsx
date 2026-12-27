import React, { useEffect, useState } from 'react';
import {
  CheckCircle,
  PlugsConnected,
  ArrowsClockwise,
  WarningCircle,
} from '@phosphor-icons/react';
import type { AiProviderConfig, AiUsageLedger } from '../../core/domain/types';
import {
  PROVIDER_PRESETS,
  fetchProviderModels,
  testProviderConnectivity,
} from '../../core/ai/providers';
import { BottomSheet } from '../ui/BottomSheet';

interface AiProviderSheetProps {
  open: boolean;
  onClose: () => void;
  providers: AiProviderConfig[];
  onSaveProvider: (provider: AiProviderConfig) => Promise<void> | void;
  onSelectActiveProvider: (providerId: string) => Promise<void> | void;
  todayUsage: AiUsageLedger | null;
  guided?: boolean;
  onSavedAndReturn?: () => void;
}

export const AiProviderSheet: React.FC<AiProviderSheetProps> = ({
  open,
  onClose,
  providers,
  onSaveProvider,
  onSelectActiveProvider,
  todayUsage,
  guided = false,
  onSavedAndReturn,
}) => {
  const activeProvider = providers.find((p) => p.isActive) ?? providers[0];
  const [selectedId, setSelectedId] = useState<string>(activeProvider?.id ?? PROVIDER_PRESETS[0].id);
  const [draft, setDraft] = useState<AiProviderConfig | null>(null);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testPassed, setTestPassed] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    const target = providers.find((p) => p.id === selectedId) ?? activeProvider;
    if (target) {
      setDraft({ ...target });
    } else {
      const preset = PROVIDER_PRESETS.find((p) => p.id === selectedId) ?? PROVIDER_PRESETS[0];
      setDraft({ ...preset, apiKey: '', isActive: false });
    }
    setStatusMsg(null);
    setAvailableModels([]);
    setTestPassed(false);
  }, [open, selectedId, providers, activeProvider]);

  const handleSelectPreset = (presetId: string) => {
    setSelectedId(presetId);
    const existing = providers.find((p) => p.id === presetId);
    if (existing) {
      setDraft({ ...existing });
    } else {
      const preset = PROVIDER_PRESETS.find((p) => p.id === presetId) ?? PROVIDER_PRESETS[0];
      setDraft({ ...preset, apiKey: '', isActive: false });
    }
    setStatusMsg(null);
    setAvailableModels([]);
    setTestPassed(false);
  };

  const handleFetchModels = async () => {
    if (!draft) return;
    setFetchingModels(true);
    setStatusMsg(null);
    try {
      const models = await fetchProviderModels(draft);
      setAvailableModels(models);
      setStatusMsg({
        ok: true,
        text: models.length > 0 ? `已获取 ${models.length} 个可用模型` : '接口未返回模型列表',
      });
    } catch (err) {
      setStatusMsg({
        ok: false,
        text: err instanceof Error ? err.message : '获取模型列表失败',
      });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTest = async () => {
    if (!draft) return;
    setTesting(true);
    setStatusMsg(null);
    const res = await testProviderConnectivity(draft);
    setStatusMsg({ ok: res.ok, text: res.message });
    setTestPassed(res.ok);
    setTesting(false);
  };

  const handleSave = async () => {
    if (!draft) return;
    await onSaveProvider(draft);
    await onSelectActiveProvider(draft.id);
    setStatusMsg({ ok: true, text: '已保存并设为当前默认引擎' });
    if (onSavedAndReturn) {
      window.setTimeout(() => {
        onSavedAndReturn();
      }, 280);
    }
  };

  const inputTokens = todayUsage?.inputTokens ?? 0;
  const cachedTokens = todayUsage?.cachedInputTokens ?? 0;
  const hitRatePct = inputTokens > 0 ? Math.round((cachedTokens / inputTokens) * 100) : 0;
  const costCny = todayUsage?.estimatedCostCny ?? 0;
  const requests = todayUsage?.requests ?? 0;

  const hasKeyOrLocal = Boolean(draft?.apiKey?.trim()) || draft?.id === 'ollama';
  const wizardStep = !draft
    ? 1
    : !hasKeyOrLocal
      ? 2
      : !testPassed
        ? 3
        : 4;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={guided ? '配置 AI 模型向导' : 'AI 模型引擎与钱包护栏'}
      detent="full"
    >
      {guided && (
        <div
          className="flex items-center justify-between gap-2 pb-4 mb-5"
          style={{ borderBottom: '0.5px solid var(--hairline)' }}
        >
          {(['选服务商', '填 Key', '测连通', '保存返回'] as const).map((label, idx) => {
            const stepNum = idx + 1;
            const done = stepNum < wizardStep;
            const active = stepNum === wizardStep;
            return (
              <div key={label} className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 tabular-nums font-medium"
                  style={{
                    fontSize: '13px',
                    background: done || active ? 'var(--accent)' : 'var(--bg-subtle)',
                    color: done || active ? 'var(--accent-ink)' : 'var(--ink-secondary)',
                    opacity: done ? 0.72 : 1,
                  }}
                >
                  {stepNum}
                </span>
                <span
                  className="truncate"
                  style={{
                    fontSize: '13px',
                    color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* Today's usage ledger */}
      <div
        className="rounded-2xl p-4 mb-5"
        style={{ background: 'var(--bg-canvas)' }}
      >
        <div
          className="font-medium mb-3"
          style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}
        >
          今日用量账本
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <div style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>请求次数</div>
            <div className="font-semibold tabular-nums mt-0.5" style={{ fontSize: '18px' }}>
              {requests}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>KV-Cache 命中</div>
            <div className="font-semibold tabular-nums mt-0.5" style={{ fontSize: '18px' }}>
              {hitRatePct}%
            </div>
          </div>
          <div>
            <div style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}>预估花费</div>
            <div className="font-semibold tabular-nums mt-0.5" style={{ fontSize: '18px' }}>
              ¥{costCny.toFixed(4)}
            </div>
          </div>
        </div>
      </div>

      {/* 9 Provider Presets */}
      <div className="mb-5">
        <div
          className="font-medium mb-2"
          style={{ fontSize: '14px', color: 'var(--ink-secondary)' }}
        >
          选择服务商预设
        </div>
        <div className="flex flex-wrap gap-2">
          {PROVIDER_PRESETS.map((preset) => {
            const isSelected = draft?.id === preset.id;
            const isCurrentActive = activeProvider?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectPreset(preset.id)}
                className="px-3.5 py-2 rounded-full border-0 cursor-pointer transition-colors"
                style={{
                  fontSize: '13px',
                  background: isSelected ? 'var(--accent)' : 'var(--bg-subtle)',
                  color: isSelected ? 'var(--accent-ink)' : 'var(--ink-primary)',
                  fontWeight: isSelected || isCurrentActive ? 600 : 400,
                }}
              >
                {preset.name}
              </button>
            );
          })}
        </div>
      </div>

      {draft && (
        <div className="space-y-4">
          <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
            <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                接口地址 (Base URL)
              </label>
              <input
                type="url"
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                placeholder="https://api.deepseek.com/v1"
                className="w-full bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>

            <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                API Key
              </label>
              <input
                type="password"
                value={draft.apiKey}
                onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                placeholder={draft.id === 'ollama' ? '本地 Ollama 可留空' : 'sk-...'}
                className="w-full bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>

            <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  模型名称 (Model)
                </label>
                <button
                  type="button"
                  onClick={handleFetchModels}
                  disabled={fetchingModels}
                  className="flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
                  style={{ fontSize: '13px', color: 'var(--accent)' }}
                >
                  <ArrowsClockwise size={15} weight="regular" />
                  <span>{fetchingModels ? '拉取中...' : '拉取 /models'}</span>
                </button>
              </div>
              <input
                type="text"
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                className="w-full bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
              {availableModels.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2.5">
                  {availableModels.slice(0, 12).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setDraft({ ...draft, model: m })}
                      className="px-2.5 py-1 rounded-lg border-0 cursor-pointer"
                      style={{
                        fontSize: '13px',
                        background: draft.model === m ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                        color: draft.model === m ? 'var(--accent)' : 'var(--ink-secondary)',
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="px-4 py-3">
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                浏览器跨域代理 URL（可选）
              </label>
              <input
                type="url"
                value={draft.corsProxyUrl ?? ''}
                onChange={(e) => setDraft({ ...draft, corsProxyUrl: e.target.value })}
                placeholder="https://your-cors-proxy.example.com"
                className="w-full bg-transparent border-0 outline-none p-0"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>
          </div>

          {/* Hard wallet fuse limits */}
          <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
            <div className="px-4 py-3" style={{ borderBottom: '0.5px solid var(--hairline)' }}>
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                单次任务 Token 上限（硬熔断）
              </label>
              <input
                type="number"
                min={1000}
                step={1000}
                value={draft.maxTokensPerTask}
                onChange={(e) =>
                  setDraft({ ...draft, maxTokensPerTask: Math.max(1000, Number(e.target.value) || 0) })
                }
                className="w-full bg-transparent border-0 outline-none p-0 tabular-nums"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>

            <div className="px-4 py-3">
              <label className="block mb-1" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                每日 Token 总预算（硬熔断）
              </label>
              <input
                type="number"
                min={5000}
                step={5000}
                value={draft.dailyTokenBudget}
                onChange={(e) =>
                  setDraft({ ...draft, dailyTokenBudget: Math.max(5000, Number(e.target.value) || 0) })
                }
                className="w-full bg-transparent border-0 outline-none p-0 tabular-nums"
                style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
              />
            </div>
          </div>

          {statusMsg && (
            <div
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl"
              style={{
                fontSize: '13px',
                background: statusMsg.ok ? 'var(--accent-soft)' : 'var(--danger-soft)',
                color: statusMsg.ok ? 'var(--accent)' : 'var(--danger)',
              }}
            >
              {statusMsg.ok ? (
                <CheckCircle size={18} weight="fill" />
              ) : (
                <WarningCircle size={18} weight="fill" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing}
              className="flex-1 py-3 rounded-xl border-0 cursor-pointer font-medium flex items-center justify-center gap-1.5"
              style={{
                fontSize: '15px',
                background: 'var(--bg-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              <PlugsConnected size={18} weight="regular" />
              <span>{testing ? '测试中...' : '测试连通性'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              className="flex-1 py-3 rounded-xl border-0 cursor-pointer font-medium"
              style={{
                fontSize: '15px',
                background: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              保存并启用
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
};
