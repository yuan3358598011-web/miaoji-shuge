import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle,
  LinkSimple,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import type { SkillPackage } from '../../core/domain/types';
import { normalizeGitHubSkillUrl, parseSkillMarkdown } from '../../core/skills/skillEngine';
import { bridgeFetch } from '../../core/platform/nativeBridge';
import { BottomSheet } from '../ui/BottomSheet';
import { SegmentedControl } from '../ui/SegmentedControl';

interface SkillWorkshopSheetProps {
  open: boolean;
  onClose: () => void;
  skills: SkillPackage[];
  activeSkillId: string;
  onSelectActiveSkill: (skillId: string) => Promise<void> | void;
  onSaveSkill: (skill: SkillPackage) => Promise<void> | void;
  onDeleteSkill: (skillId: string) => Promise<void> | void;
}

const DEFAULT_NEW_SKILL_MD = `---
name: 我的自定义技能包
description: 描述此技能包适用的学科或笔记整理风格
version: 1.0.0
---

请按以下原则整理笔记与划重点：
1. 保留核心概念与因果链条，使用清晰的 Markdown 层级。
2. 重点标记高频考点、专有名词与易混淆边界条件。
3. 闪卡提问简洁明确，背面给出精准答案。`;

type SkillFilter = 'all' | 'github' | 'custom';

export const SkillWorkshopSheet: React.FC<SkillWorkshopSheetProps> = ({
  open,
  onClose,
  skills,
  activeSkillId,
  onSelectActiveSkill,
  onSaveSkill,
  onDeleteSkill,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<SkillFilter>('all');
  const [editingSkill, setEditingSkill] = useState<SkillPackage | null>(null);
  const [rawDraft, setRawDraft] = useState('');
  const [ghPanelOpen, setGhPanelOpen] = useState(false);
  const [ghUrl, setGhUrl] = useState('');
  const [ghBusy, setGhBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const visibleSkills = useMemo(() => {
    if (filter === 'github') return skills.filter((s) => Boolean(s.sourceRepo));
    if (filter === 'custom') return skills.filter((s) => !s.builtIn);
    return skills;
  }, [skills, filter]);

  const handleUploadMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSkillMarkdown(text);
    await onSaveSkill(parsed);
    await onSelectActiveSkill(parsed.id);
    setFeedback({ kind: 'ok', text: `已导入技能包「${parsed.name}」并设为当前默认` });
    e.target.value = '';
  };

  const handleFetchGitHub = async () => {
    const rawUrl = normalizeGitHubSkillUrl(ghUrl);
    if (!rawUrl) return;
    setGhBusy(true);
    setFeedback(null);
    try {
      const res = await bridgeFetch({ url: rawUrl, method: 'GET' });
      if (!res.ok || !res.body.trim()) {
        throw new Error(`HTTP ${res.status}：无法读取该 SKILL.md`);
      }
      const parsed = parseSkillMarkdown(res.body);
      const repoMatch = ghUrl.trim().match(/^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)$/)
        ?? rawUrl.match(/raw\.githubusercontent\.com\/([^/\s]+\/[^/\s]+)/i);
      const enriched: SkillPackage = {
        ...parsed,
        sourceRepo: parsed.sourceRepo ?? repoMatch?.[1],
        sourceUrl: parsed.sourceUrl ?? (repoMatch?.[1] ? `https://github.com/${repoMatch[1]}` : rawUrl),
      };
      await onSaveSkill(enriched);
      await onSelectActiveSkill(enriched.id);
      setGhUrl('');
      setGhPanelOpen(false);
      setFeedback({ kind: 'ok', text: `已从 GitHub 导入「${enriched.name}」并设为默认` });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'GitHub 拉取失败，请检查网络或链接格式',
      });
    } finally {
      setGhBusy(false);
    }
  };

  const openEditor = (skill?: SkillPackage) => {
    if (skill) {
      setEditingSkill(skill);
      setRawDraft(skill.rawMarkdown);
    } else {
      setEditingSkill({
        id: '',
        name: '',
        description: '',
        rawMarkdown: DEFAULT_NEW_SKILL_MD,
        body: '',
        version: '1.0.0',
        builtIn: false,
        updatedAt: Date.now(),
      });
      setRawDraft(DEFAULT_NEW_SKILL_MD);
    }
  };

  const handleSaveEditor = async () => {
    if (!editingSkill) return;
    const parsed = parseSkillMarkdown(rawDraft, editingSkill.id || undefined);
    const toSave: SkillPackage = {
      ...parsed,
      builtIn: editingSkill.builtIn,
      sourceRepo: parsed.sourceRepo ?? editingSkill.sourceRepo,
      sourceUrl: parsed.sourceUrl ?? editingSkill.sourceUrl,
    };
    await onSaveSkill(toSave);
    setEditingSkill(null);
    setFeedback({ kind: 'ok', text: `已保存技能包「${toSave.name}」` });
  };

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title="技能包工坊 (SKILL.md)"
        detent="full"
        headerRight={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGhPanelOpen((v) => !v)}
              className="px-3 h-8 rounded-full border-0 cursor-pointer flex items-center gap-1"
              style={{
                fontSize: '13px',
                background: ghPanelOpen ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                color: ghPanelOpen ? 'var(--accent)' : 'var(--ink-primary)',
              }}
            >
              <LinkSimple size={15} weight="regular" />
              <span>GitHub</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 h-8 rounded-full border-0 cursor-pointer flex items-center gap-1"
              style={{
                fontSize: '13px',
                background: 'var(--bg-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              <UploadSimple size={15} weight="regular" />
              <span>导入</span>
            </button>
            <button
              type="button"
              onClick={() => openEditor()}
              className="px-3 h-8 rounded-full border-0 cursor-pointer flex items-center gap-1"
              style={{
                fontSize: '13px',
                background: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              <Plus size={15} weight="regular" />
              <span>新建</span>
            </button>
          </div>
        }
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".md,.markdown,text/markdown"
          className="hidden"
          onChange={handleUploadMd}
        />

        {ghPanelOpen && (
          <div
            className="mb-4 p-3.5 rounded-[14px] space-y-2.5 animate-pane-fade"
            style={{ background: 'var(--bg-subtle)' }}
          >
            <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              输入仓库简写（如 Psykt47/anki-flashcard-skill）或 GitHub SKILL.md 链接
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={ghUrl}
                onChange={(e) => setGhUrl(e.target.value)}
                placeholder="owner/repo 或 https://github.com/..."
                className="flex-1 h-9 px-3 rounded-xl text-[14px] outline-none"
                style={{
                  background: 'var(--bg-surface)',
                  border: '0.5px solid var(--hairline)',
                  color: 'var(--ink-primary)',
                }}
              />
              <button
                type="button"
                disabled={ghBusy || !ghUrl.trim()}
                onClick={() => void handleFetchGitHub()}
                className="px-4 h-9 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-45 shrink-0"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '13px' }}
              >
                {ghBusy ? '拉取中…' : '拉取导入'}
              </button>
            </div>
          </div>
        )}

        <div className="mb-4 flex items-center justify-between gap-3">
          <SegmentedControl
            ariaLabel="筛选技能包来源"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: `全部 (${skills.length})` },
              { id: 'github', label: 'GitHub 精选' },
              { id: 'custom', label: '自定义' },
            ]}
          />
        </div>

        {feedback && (
          <div
            className="mb-4 px-3.5 py-2.5 rounded-xl animate-pop-in"
            style={{
              fontSize: '13px',
              background: feedback.kind === 'err' ? 'var(--danger-soft)' : 'var(--accent-soft)',
              color: feedback.kind === 'err' ? 'var(--danger)' : 'var(--accent)',
            }}
          >
            {feedback.text}
          </div>
        )}

        {visibleSkills.length === 0 ? (
          <div
            className="py-12 text-center rounded-[14px]"
            style={{ background: 'var(--bg-canvas)', fontSize: '14px', color: 'var(--ink-secondary)' }}
          >
            当前分类下暂无技能包，可点击右上角「GitHub」「导入」或「新建」添加
          </div>
        ) : (
          <div
            key={filter}
            className="rounded-[14px] overflow-hidden animate-pane-fade"
            style={{ background: 'var(--bg-canvas)', border: '0.5px solid var(--hairline)' }}
          >
            {visibleSkills.map((skill, idx) => {
              const isActive = skill.id === activeSkillId;
              return (
                <div
                  key={skill.id}
                  className="px-4 py-3.5 flex items-start justify-between gap-3"
                  style={{
                    borderBottom: idx < visibleSkills.length - 1 ? '0.5px solid var(--hairline)' : 'none',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectActiveSkill(skill.id)}
                    className="no-press-scale flex-1 text-left bg-transparent border-0 p-0 cursor-pointer min-w-0"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="font-medium truncate"
                        style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
                      >
                        {skill.name}
                      </span>
                      {isActive && (
                        <CheckCircle size={17} weight="fill" style={{ color: 'var(--accent)' }} />
                      )}
                    </div>
                    <p
                      className="m-0 mt-1 leading-relaxed"
                      style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                    >
                      {skill.description}
                    </p>
                    <div
                      className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1"
                      style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}
                    >
                      <span>{skill.sourceRepo ? 'GitHub 改编' : skill.builtIn ? '内置规范' : '自定义'}</span>
                      <span>版本 {skill.version}</span>
                      {skill.sourceRepo && skill.sourceUrl && (
                        <a
                          href={skill.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          style={{ color: 'var(--ink-secondary)', textDecoration: 'underline', textUnderlineOffset: '2px' }}
                        >
                          {skill.sourceRepo}
                        </a>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`编辑 ${skill.name}`}
                      onClick={() => openEditor(skill)}
                      className="w-8 h-8 rounded-full border-0 cursor-pointer flex items-center justify-center"
                      style={{ background: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
                    >
                      <PencilSimple size={16} weight="regular" />
                    </button>
                    {!skill.builtIn && (
                      <button
                        type="button"
                        aria-label={`删除 ${skill.name}`}
                        onClick={() => onDeleteSkill(skill.id)}
                        className="w-8 h-8 rounded-full border-0 cursor-pointer flex items-center justify-center"
                        style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                      >
                        <Trash size={16} weight="regular" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </BottomSheet>

      {/* Nested BottomSheet for editing rawMarkdown */}
      <BottomSheet
        open={Boolean(editingSkill)}
        onClose={() => setEditingSkill(null)}
        title={editingSkill?.id ? '编辑 SKILL.md' : '新建 SKILL.md'}
        detent="full"
      >
        <p className="m-0 mb-3" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
          支持 YAML Frontmatter（name、description、version、source）与 Markdown 提示词正文。
        </p>
        <textarea
          value={rawDraft}
          onChange={(e) => setRawDraft(e.target.value)}
          rows={15}
          className="w-full rounded-[14px] p-4 border-0 outline-none resize-y leading-relaxed"
          style={{
            fontSize: '14px',
            background: 'var(--bg-canvas)',
            color: 'var(--ink-primary)',
            border: '0.5px solid var(--hairline)',
          }}
        />
        <div className="flex justify-end gap-3 mt-4">
          <button
            type="button"
            onClick={() => setEditingSkill(null)}
            className="px-5 py-2.5 rounded-xl border-0 cursor-pointer font-medium"
            style={{
              fontSize: '15px',
              background: 'var(--bg-subtle)',
              color: 'var(--ink-primary)',
            }}
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSaveEditor}
            className="px-5 py-2.5 rounded-xl border-0 cursor-pointer font-medium"
            style={{
              fontSize: '15px',
              background: 'var(--accent)',
              color: 'var(--accent-ink)',
            }}
          >
            保存技能包
          </button>
        </div>
      </BottomSheet>
    </>
  );
};
