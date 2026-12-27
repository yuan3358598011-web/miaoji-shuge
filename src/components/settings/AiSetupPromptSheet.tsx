import React from 'react';
import { Key, ShieldCheck } from '@phosphor-icons/react';
import { BottomSheet } from '../ui/BottomSheet';

interface AiSetupPromptSheetProps {
  open: boolean;
  onClose: () => void;
  contextLabel?: string;
  onStartSetup: () => void;
}

const STEPS = [
  '选择服务商预设（如 DeepSeek、通义千问、OpenAI 或本地 Ollama）',
  '粘贴 API Key 并一键拉取可用模型列表',
  '测试连通性并确认每日 Token 预算熔断上限',
  '保存后自动返回当前页面继续操作',
];

/**
 * Restrained bottom-sheet prompt shown whenever an AI action is triggered
 * without a configured API Key. Strictly adheres to DESIGN.md (no center modal,
 * no full-width colored alert banner, >=13px type, hairline dividers).
 */
export const AiSetupPromptSheet: React.FC<AiSetupPromptSheetProps> = ({
  open,
  onClose,
  contextLabel,
  onStartSetup,
}) => {
  return (
    <BottomSheet open={open} onClose={onClose} title="先配置 AI 模型接口">
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
            style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)' }}
          >
            <Key size={20} weight="regular" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-medium" style={{ fontSize: '15px', color: 'var(--ink-primary)' }}>
              {contextLabel ? `「${contextLabel}」需要有效的 API Key` : '当前尚未配置 AI 接口密钥'}
            </div>
            <p className="m-0 mt-1 leading-relaxed" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              离线规则整理仍可随时免费使用。只需四步即可接入你自己的大模型接口：
            </p>
          </div>
        </div>

        <ol className="m-0 pl-0 list-none" style={{ borderTop: '0.5px solid var(--hairline)' }}>
          {STEPS.map((label, idx) => (
            <li
              key={label}
              className="flex items-center gap-3 py-3"
              style={{ borderBottom: '0.5px solid var(--hairline)' }}
            >
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 tabular-nums font-medium"
                style={{
                  fontSize: '13px',
                  background: idx === 0 ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  color: idx === 0 ? 'var(--accent)' : 'var(--ink-secondary)',
                }}
              >
                {idx + 1}
              </span>
              <span style={{ fontSize: '14px', color: 'var(--ink-primary)' }}>{label}</span>
            </li>
          ))}
        </ol>

        <div className="flex items-start gap-2" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
          <ShieldCheck size={17} weight="regular" className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
          <span>密钥仅保存在本机浏览器/设备沙箱中，导出 `.rembook.zip` 默认自动剥离，且绝不静默重试计费。</span>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 h-11 rounded-xl border-0 cursor-pointer font-medium"
            style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '15px' }}
          >
            稍后再说
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartSetup();
            }}
            className="flex-1 h-11 rounded-xl border-0 cursor-pointer font-medium"
            style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '15px' }}
          >
            开始配置
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
