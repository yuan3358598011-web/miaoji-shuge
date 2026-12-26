import React, { useRef, useState } from 'react';
import {
  CheckCircle,
  PencilSimple,
  Plus,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import type { SkillPackage } from '../../core/domain/types';
import { parseSkillMarkdown } from '../../core/skills/skillEngine';
import { BottomSheet } from '../ui/BottomSheet';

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
  const [editingSkill, setEditingSkill] = useState<SkillPackage | null>(null);
  const [rawDraft, setRawDraft] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleUploadMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseSkillMarkdown(text);
    await onSaveSkill(parsed);
    await onSelectActiveSkill(parsed.id);
    setFeedback(`已导入技能包「${parsed.name}」并设为当前默认`);
    e.target.value = '';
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
    };
    await onSaveSkill(toSave);
    setEditingSkill(null);
    setFeedback(`已保存技能包「${toSave.name}」`);
  };

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title="技能包工坊 (SKILL.md)"
        detent="full"
        headerRight={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-full border-0 cursor-pointer flex items-center gap-1.5"
              style={{
                fontSize: '13px',
                background: 'var(--bg-subtle)',
                color: 'var(--ink-primary)',
              }}
            >
              <UploadSimple size={16} weight="regular" />
              <span>导入</span>
            </button>
            <button
              type="button"
              onClick={() => openEditor()}
              className="px-3 py-1.5 rounded-full border-0 cursor-pointer flex items-center gap-1.5"
              style={{
                fontSize: '13px',
                background: 'var(--accent)',
                color: 'var(--accent-ink)',
              }}
            >
              <Plus size={16} weight="regular" />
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

        {feedback && (
          <div
            className="mb-4 px-3.5 py-2.5 rounded-xl"
            style={{
              fontSize: '13px',
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
            }}
          >
            {feedback}
          </div>
        )}

        <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-canvas)' }}>
          {skills.map((skill, idx) => {
            const isActive = skill.id === activeSkillId;
            return (
              <div
                key={skill.id}
                className="px-4 py-3.5 flex items-start justify-between gap-3"
                style={{
                  borderBottom: idx < skills.length - 1 ? '0.5px solid var(--hairline)' : 'none',
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelectActiveSkill(skill.id)}
                  className="flex-1 text-left bg-transparent border-0 p-0 cursor-pointer min-w-0"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="font-medium truncate"
                      style={{ fontSize: '15px', color: 'var(--ink-primary)' }}
                    >
                      {skill.name}
                    </span>
                    {isActive && (
                      <CheckCircle size={18} weight="fill" style={{ color: 'var(--accent)' }} />
                    )}
                  </div>
                  <p
                    className="m-0 mt-1 leading-relaxed"
                    style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                  >
                    {skill.description}
                  </p>
                  <div
                    className="mt-1.5"
                    style={{ fontSize: '13px', color: 'var(--ink-tertiary)' }}
                  >
                    {skill.builtIn ? '内置规范' : '自定义'} 版本 {skill.version}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`编辑 ${skill.name}`}
                    onClick={() => openEditor(skill)}
                    className="w-9 h-9 rounded-full border-0 cursor-pointer flex items-center justify-center"
                    style={{ background: 'var(--bg-subtle)', color: 'var(--ink-secondary)' }}
                  >
                    <PencilSimple size={17} weight="regular" />
                  </button>
                  {!skill.builtIn && (
                    <button
                      type="button"
                      aria-label={`删除 ${skill.name}`}
                      onClick={() => onDeleteSkill(skill.id)}
                      className="w-9 h-9 rounded-full border-0 cursor-pointer flex items-center justify-center"
                      style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}
                    >
                      <Trash size={17} weight="regular" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </BottomSheet>

      {/* Nested BottomSheet for editing rawMarkdown */}
      <BottomSheet
        open={Boolean(editingSkill)}
        onClose={() => setEditingSkill(null)}
        title={editingSkill?.id ? '编辑 SKILL.md' : '新建 SKILL.md'}
        detent="full"
      >
        <p className="m-0 mb-3" style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
          支持 YAML Frontmatter（name、description、version）与 Markdown 提示词正文。
        </p>
        <textarea
          value={rawDraft}
          onChange={(e) => setRawDraft(e.target.value)}
          rows={15}
          className="w-full rounded-2xl p-4 border-0 outline-none resize-y leading-relaxed"
          style={{
            fontSize: '14px',
            background: 'var(--bg-canvas)',
            color: 'var(--ink-primary)',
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
