import React, { useEffect, useRef, useState } from 'react';
import { ArrowCounterClockwise, BracketsSquare, Check, Trash } from '@phosphor-icons/react';
import type { Flashcard } from '../../core/domain/types';
import {
  CLOZE_BLANK,
  formatClozeBackAnswers,
  parseClozeBackAnswers,
} from '../../core/memory/clozeBuilder';
import { stripSentenceIdsFromNote } from '../../core/ai/aiPipeline';
import { BottomSheet } from '../ui/BottomSheet';

export interface FlashcardEditorSheetProps {
  open: boolean;
  card: Flashcard | null;
  onClose: () => void;
  onSave: (
    cardId: string,
    patch: { front: string; back: string; sourceExcerpt?: string }
  ) => Promise<void> | void;
  onDelete?: (cardId: string) => Promise<void> | void;
}

const BLANK_SPLIT_RE = /(【\s*_{2,}\s*】)/g;
const BLANK_MATCH_RE = /^【\s*_{2,}\s*】$/;

export const FlashcardEditorSheet: React.FC<FlashcardEditorSheetProps> = ({
  open,
  card,
  onClose,
  onSave,
  onDelete,
}) => {
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [sourceExcerpt, setSourceExcerpt] = useState<string | undefined>(undefined);
  const [hint, setHint] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const frontInputRef = useRef<HTMLTextAreaElement | null>(null);
  const savedSelRef = useRef<{ start: number; end: number } | null>(null);

  useEffect(() => {
    if (open && card) {
      setFront(stripSentenceIdsFromNote(card.front));
      setBack(stripSentenceIdsFromNote(card.back));
      setSourceExcerpt(card.sourceExcerpt ? stripSentenceIdsFromNote(card.sourceExcerpt) : undefined);
      setHint('');
      setConfirmDelete(false);
      setSaving(false);
      savedSelRef.current = null;
    }
  }, [open, card]);

  const syncSelection = () => {
    const el = frontInputRef.current;
    if (!el) return;
    savedSelRef.current = {
      start: el.selectionStart ?? 0,
      end: el.selectionEnd ?? 0,
    };
  };

  const handleSetSelectionAsCloze = () => {
    const el = frontInputRef.current;
    const start = el ? (el.selectionStart ?? 0) : (savedSelRef.current?.start ?? 0);
    const end = el ? (el.selectionEnd ?? 0) : (savedSelRef.current?.end ?? 0);

    const safeStart = Math.max(0, Math.min(start, front.length));
    const safeEnd = Math.max(safeStart, Math.min(end, front.length));
    const rawSelected = front.slice(safeStart, safeEnd);
    const word = rawSelected.trim();

    if (safeEnd <= safeStart || !word) {
      setHint('请先在正面文本框中选中要挖空的词');
      return;
    }

    const lead = rawSelected.length - rawSelected.trimStart().length;
    const trail = rawSelected.length - rawSelected.trimEnd().length;
    const replaceStart = safeStart + lead;
    const replaceEnd = safeEnd - trail;

    const before = front.slice(0, replaceStart);
    const after = front.slice(replaceEnd);
    const blanksBefore = (before.match(/【\s*_{2,}\s*】/g) ?? []).length;
    const prevBlankCount = (front.match(/【\s*_{2,}\s*】/g) ?? []).length;

    const nextFront = `${before}${CLOZE_BLANK}${after}`;
    setFront(nextFront);
    setHint('');

    const existingAnswers = parseClozeBackAnswers(back);
    let nextBack: string;
    if (prevBlankCount === 0 && existingAnswers.length === 0) {
      nextBack = word;
    } else if (existingAnswers.length === 0) {
      nextBack = word;
    } else {
      const insertAt = Math.max(0, Math.min(blanksBefore, existingAnswers.length));
      const nextAnswers = [...existingAnswers];
      nextAnswers.splice(insertAt, 0, word);
      nextBack = formatClozeBackAnswers(nextAnswers);
    }
    setBack(nextBack);

    const caretPos = replaceStart + CLOZE_BLANK.length;
    savedSelRef.current = { start: caretPos, end: caretPos };
    requestAnimationFrame(() => {
      if (frontInputRef.current) {
        frontInputRef.current.focus();
        frontInputRef.current.setSelectionRange(caretPos, caretPos);
      }
    });
  };

  const handleRestoreSource = () => {
    if (!sourceExcerpt) return;
    setFront(sourceExcerpt);
    setBack('');
    setHint('已恢复原文，请在正面文本框重新选中要挖空的词');
    savedSelRef.current = null;
  };

  const handleSave = async () => {
    if (!card || !front.trim() || !back.trim() || saving) return;
    setSaving(true);
    try {
      await onSave(card.id, {
        front: front.trim(),
        back: back.trim(),
        ...(sourceExcerpt !== undefined ? { sourceExcerpt } : {}),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!card || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    try {
      await onDelete(card.id);
    } finally {
      setSaving(false);
    }
  };

  const renderPreview = () => {
    const text = front.trim();
    if (!text) {
      return (
        <span style={{ color: 'var(--ink-tertiary)', fontSize: '14px' }}>
          输入正面问题后将在此实时预览挖空效果
        </span>
      );
    }
    const parts = text.split(BLANK_SPLIT_RE);
    return parts.map((part, idx) =>
      BLANK_MATCH_RE.test(part) ? (
        <span
          key={`prev-clz-${idx}`}
          className="inline-block whitespace-nowrap px-1.5 mx-0.5 rounded-md font-medium"
          style={{
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
          }}
        >
          {CLOZE_BLANK}
        </span>
      ) : (
        <React.Fragment key={`prev-seg-${idx}`}>{part}</React.Fragment>
      )
    );
  };

  const canSave = Boolean(card && front.trim() && back.trim() && !saving);

  return (
    <BottomSheet open={open} onClose={onClose} title="修正闪卡" detent="full">
      <div className="space-y-5">
        {/* Front Question */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="flashcard-editor-front"
              className="font-medium"
              style={{ fontSize: '14px', color: 'var(--ink-primary)' }}
            >
              正面问题
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleSetSelectionAsCloze}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-full border-0 cursor-pointer font-medium"
                style={{
                  background: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  fontSize: '13px',
                }}
              >
                <BracketsSquare size={15} />
                <span>选中词设为挖空</span>
              </button>
              {sourceExcerpt && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleRestoreSource}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-full border-0 cursor-pointer"
                  style={{
                    background: 'var(--bg-subtle)',
                    color: 'var(--ink-secondary)',
                    fontSize: '13px',
                  }}
                >
                  <ArrowCounterClockwise size={14} />
                  <span>恢复原文</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            id="flashcard-editor-front"
            ref={frontInputRef}
            rows={4}
            value={front}
            onChange={(e) => {
              setFront(e.target.value);
              if (hint) setHint('');
            }}
            onSelect={syncSelection}
            onMouseUp={syncSelection}
            onKeyUp={syncSelection}
            placeholder="输入正面提问内容，或选中词语点击「选中词设为挖空」…"
            className="w-full rounded-xl px-3.5 py-3 border-0 resize-y leading-relaxed"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--ink-primary)',
              fontSize: '15px',
              fontFamily: 'var(--font-serif)',
            }}
          />

          {hint && (
            <p className="m-0" style={{ fontSize: '13px', color: 'var(--accent)' }}>
              {hint}
            </p>
          )}
        </section>

        {/* Front Preview (single-surface subtle fill, no nested borders) */}
        <section className="space-y-1.5">
          <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>正面预览</div>
          <div
            className="rounded-xl px-4 py-3.5 leading-relaxed whitespace-pre-line font-serif-editorial"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--ink-primary)',
              fontSize: '16px',
            }}
          >
            {renderPreview()}
          </div>
        </section>

        {/* Back Answer */}
        <section className="space-y-2">
          <label
            htmlFor="flashcard-editor-back"
            className="block font-medium"
            style={{ fontSize: '14px', color: 'var(--ink-primary)' }}
          >
            背面答案
          </label>
          <textarea
            id="flashcard-editor-back"
            rows={4}
            value={back}
            onChange={(e) => setBack(e.target.value)}
            placeholder="输入背面答案，多空可使用 ① ② ③ 分行对应…"
            className="w-full rounded-xl px-3.5 py-3 border-0 resize-y leading-relaxed"
            style={{
              background: 'var(--bg-subtle)',
              color: 'var(--ink-primary)',
              fontSize: '15px',
              fontFamily: 'var(--font-serif)',
            }}
          />
        </section>

        {/* Footer Actions */}
        <div
          className="flex items-center justify-between gap-3 pt-4"
          style={{ borderTop: '0.5px solid var(--hairline)' }}
        >
          {onDelete && card ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 h-11 px-4 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-50"
                style={{
                  background: confirmDelete ? 'var(--danger)' : 'var(--danger-soft)',
                  color: confirmDelete ? '#ffffff' : 'var(--danger)',
                  fontSize: '14px',
                }}
              >
                <Trash size={16} />
                <span>{confirmDelete ? '确认删除' : '删除卡片'}</span>
              </button>
              {confirmDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="h-11 px-3 rounded-xl border-0 cursor-pointer"
                  style={{
                    background: 'var(--bg-subtle)',
                    color: 'var(--ink-secondary)',
                    fontSize: '14px',
                  }}
                >
                  取消
                </button>
              )}
            </div>
          ) : (
            <span />
          )}

          <button
            type="button"
            disabled={!canSave}
            onClick={() => void handleSave()}
            className="inline-flex items-center justify-center gap-1.5 h-11 px-6 rounded-xl border-0 cursor-pointer font-medium disabled:opacity-45"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-ink)',
              fontSize: '15px',
            }}
          >
            <Check size={17} weight="bold" />
            <span>{saving ? '保存中…' : '保存修改'}</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
