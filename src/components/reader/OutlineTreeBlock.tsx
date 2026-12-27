import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CaretDown,
  CaretRight,
  NotePencil,
  Plus,
  Trash,
  ArrowElbowDownRight,
  ArrowBendUpLeft,
  TreeStructure,
} from '@phosphor-icons/react';
import type { OutlineNode } from '../../core/domain/types';
import {
  countOutlineNodesRecursive,
  deleteOutlineNode,
  findOutlineNode,
  indentOutlineNode,
  insertOutlineChild,
  insertOutlineSiblingAfter,
  outdentOutlineNode,
  updateOutlineNodeNote,
  updateOutlineNodeText,
} from '../../core/connectors/outlineTree';

interface OutlineTreeBlockProps {
  items: OutlineNode[];
  rootTitle?: string;
  editable?: boolean;
  onChangeItems?: (next: OutlineNode[]) => void;
  onOpenMindMap?: () => void;
  renderText: (blockId: string, text: string) => React.ReactNode;
  onMouseUpText?: (blockId: string, text: string) => void;
}

function collectCollapsibleIds(nodes: OutlineNode[], minDepth: number): Set<string> {
  const ids = new Set<string>();
  const walk = (list: OutlineNode[], depth: number) => {
    for (const n of list) {
      if (n.children.length > 0) {
        if (depth >= minDepth) ids.add(n.id);
        walk(n.children, depth + 1);
      }
    }
  };
  walk(nodes, 0);
  return ids;
}

/**
 * Mubu-style collapsible hierarchical outliner with vertical guide lines,
 * zoom/focus breadcrumb navigation, and full inline editing (Enter/Tab/Shift+Tab/Backspace).
 */
export const OutlineTreeBlock: React.FC<OutlineTreeBlockProps> = ({
  items,
  rootTitle = '全部大纲',
  editable = false,
  onChangeItems,
  onOpenMindMap,
  renderText,
  onMouseUpText,
}) => {
  const totalNodes = useMemo(() => countOutlineNodesRecursive(items), [items]);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() =>
    totalNodes > 150 ? collectCollapsibleIds(items, 2) : new Set()
  );
  const [focusedRootId, setFocusedRootId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (editingId && inputRef.current) {
      const el = inputRef.current;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [editingId]);

  useEffect(() => {
    if (editingNoteId && noteInputRef.current) {
      noteInputRef.current.focus();
    }
  }, [editingNoteId]);

  const focusedLookup = useMemo(
    () => (focusedRootId ? findOutlineNode(items, focusedRootId) : null),
    [items, focusedRootId]
  );

  const visibleRoots = useMemo(() => {
    if (focusedLookup) return focusedLookup.node.children;
    return items;
  }, [items, focusedLookup]);

  const toggleNode = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setCollapsedIds(new Set());
  const collapseToDepthTwo = () => setCollapsedIds(collectCollapsibleIds(items, 2));

  const commit = (next: OutlineNode[]) => {
    onChangeItems?.(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>, node: OutlineNode) => {
    if (!editable || !onChangeItems) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const { next, newId } = insertOutlineSiblingAfter(items, node.id, '');
      commit(next);
      setEditingId(newId);
      return;
    }

    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const next = indentOutlineNode(items, node.id);
      if (next !== items) {
        commit(next);
        setEditingId(node.id);
      }
      return;
    }

    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      const next = outdentOutlineNode(items, node.id);
      if (next !== items) {
        commit(next);
        setEditingId(node.id);
      }
      return;
    }

    if (e.key === 'Backspace' && node.text.length === 0 && node.children.length === 0) {
      e.preventDefault();
      const { next, focusId } = deleteOutlineNode(items, node.id);
      commit(next);
      setEditingId(focusId);
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      setEditingId(null);
    }
  };

  const handleAddRootNode = () => {
    if (!onChangeItems) return;
    if (focusedLookup) {
      const { next, newId } = insertOutlineChild(items, focusedLookup.node.id, '');
      commit(next);
      setEditingId(newId);
      return;
    }
    const newId = `on-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    commit([...items, { id: newId, text: '', children: [] }]);
    setEditingId(newId);
  };

  const renderNode = (node: OutlineNode, depth: number): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isCollapsed = hasChildren && collapsedIds.has(node.id);
    const isTopBranch = depth === 0 && hasChildren;
    const isEditing = editable && editingId === node.id;
    const isEditingNote = editable && editingNoteId === node.id;

    return (
      <div key={node.id} className="select-text">
        <div className="group flex items-start gap-1.5 py-1">
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleNode(node.id)}
              aria-label={isCollapsed ? '展开子节点' : '收起子节点'}
              aria-expanded={!isCollapsed}
              className="no-press-scale mt-[5px] w-5 h-5 rounded-full flex items-center justify-center bg-transparent border-0 cursor-pointer shrink-0 transition-colors hover:bg-black/5"
              style={{ color: 'var(--ink-tertiary)' }}
            >
              {isCollapsed ? (
                <CaretRight size={13} weight="bold" />
              ) : (
                <CaretDown size={13} weight="bold" />
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => editable && setFocusedRootId(node.id)}
              title={editable ? '点击聚焦到此节点' : undefined}
              aria-label={editable ? '聚焦到此节点' : undefined}
              className="no-press-scale mt-[6px] w-5 h-5 flex items-center justify-center shrink-0 bg-transparent border-0 p-0 cursor-pointer"
            >
              <span
                className="w-1.5 h-1.5 rounded-full block transition-transform group-hover:scale-125"
                style={{ background: 'var(--ink-tertiary)', opacity: 0.65 }}
              />
            </button>
          )}

          <div className="flex-1 min-w-0">
            {isEditing ? (
              <textarea
                ref={inputRef}
                value={node.text}
                rows={1}
                placeholder="输入要点（Enter 新增同级，Tab 缩进，Shift+Tab 反缩进）"
                onChange={(e) => {
                  const el = e.target;
                  el.style.height = 'auto';
                  el.style.height = `${el.scrollHeight}px`;
                  commit(updateOutlineNodeText(items, node.id, el.value));
                }}
                onKeyDown={(e) => handleKeyDown(e, node)}
                onBlur={() => {
                  // Delay slightly so row toolbar buttons can fire first
                  window.setTimeout(() => {
                    setEditingId((cur) => (cur === node.id ? null : cur));
                  }, 140);
                }}
                className={`w-full bg-transparent border-0 outline-none resize-none p-0 ${
                  isTopBranch ? 'font-semibold' : ''
                }`}
                style={{
                  lineHeight: 1.78,
                  color: 'var(--ink-primary)',
                  fontSize: 'inherit',
                  fontFamily: 'inherit',
                }}
              />
            ) : (
              <div
                onClick={(e) => {
                  if (!editable) return;
                  const sel = window.getSelection()?.toString().trim();
                  if (sel) return;
                  if ((e.target as HTMLElement).closest('button')) return;
                  e.stopPropagation();
                  setEditingId(node.id);
                }}
                onMouseUp={() => onMouseUpText?.(node.id, node.text)}
                className={`${isTopBranch ? 'font-semibold' : ''} ${editable ? 'cursor-text' : ''}`}
                style={{
                  lineHeight: 1.78,
                  color: node.text ? 'var(--ink-primary)' : 'var(--ink-tertiary)',
                }}
              >
                {node.text ? renderText(node.id, node.text) : '点击输入内容…'}
                {isCollapsed && (
                  <button
                    type="button"
                    onClick={() => toggleNode(node.id)}
                    className="ml-2 px-1.5 py-0.5 rounded-full border-0 cursor-pointer tabular-nums align-middle"
                    style={{
                      fontSize: '13px',
                      background: 'var(--bg-subtle)',
                      color: 'var(--ink-secondary)',
                    }}
                  >
                    {node.children.length}
                  </button>
                )}
              </div>
            )}

            {/* Node note (`注：`) view or inline editor */}
            {isEditingNote ? (
              <textarea
                ref={noteInputRef}
                value={node.note ?? ''}
                rows={2}
                placeholder="添加备注或解释说明（留空保存即清除）"
                onChange={(e) => commit(updateOutlineNodeNote(items, node.id, e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingNoteId(null);
                }}
                onBlur={() => setEditingNoteId(null)}
                className="w-full mt-1 bg-transparent border-0 outline-none resize-none p-0 leading-relaxed"
                style={{
                  fontSize: '13px',
                  color: 'var(--ink-secondary)',
                  borderLeft: '1.5px solid var(--accent)',
                  paddingLeft: '8px',
                }}
              />
            ) : node.note ? (
              <div
                onClick={(e) => {
                  if (!editable) return;
                  e.stopPropagation();
                  setEditingNoteId(node.id);
                }}
                className={`mt-0.5 leading-relaxed ${editable ? 'cursor-text' : ''}`}
                style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
              >
                {node.note}
              </div>
            ) : null}

            {/* Subtle inline row actions visible on hover or when editing */}
            {editable && (isEditing || isEditingNote) && (
              <div
                className="flex items-center gap-3 mt-1 pb-1"
                style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                onMouseDown={(e) => e.preventDefault()}
              >
                <button
                  type="button"
                  onClick={() => {
                    const { next, newId } = insertOutlineChild(items, node.id, '');
                    commit(next);
                    setCollapsedIds((prev) => {
                      const c = new Set(prev);
                      c.delete(node.id);
                      return c;
                    });
                    setEditingId(newId);
                  }}
                  className="inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
                  style={{ fontSize: '13px', color: 'var(--accent)' }}
                >
                  <Plus size={13} />
                  <span>子节点</span>
                </button>
                <button
                  type="button"
                  onClick={() => commit(indentOutlineNode(items, node.id))}
                  className="inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
                  style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                  title="缩进（Tab）"
                >
                  <ArrowElbowDownRight size={13} />
                  <span>缩进</span>
                </button>
                <button
                  type="button"
                  onClick={() => commit(outdentOutlineNode(items, node.id))}
                  className="inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
                  style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                  title="反缩进（Shift+Tab）"
                >
                  <ArrowBendUpLeft size={13} />
                  <span>提升</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingNoteId(node.id)}
                  className="inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
                  style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
                >
                  <NotePencil size={13} />
                  <span>备注</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const { next, focusId } = deleteOutlineNode(items, node.id);
                    commit(next);
                    setEditingId(focusId);
                  }}
                  className="inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer"
                  style={{ fontSize: '13px', color: 'var(--danger)' }}
                >
                  <Trash size={13} />
                  <span>删除</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <div
            className="ml-[9px] pl-3.5"
            style={{ borderLeft: '1px solid var(--hairline)' }}
          >
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="my-4" onClick={(e) => e.stopPropagation()}>
      {/* Breadcrumb bar when zoomed into a sub-node (Mubu focus mode) */}
      {focusedLookup && (
        <div
          className="flex flex-wrap items-center gap-1.5 pb-2.5 mb-2.5"
          style={{
            borderBottom: '0.5px solid var(--hairline)',
            fontSize: '13px',
            color: 'var(--ink-secondary)',
          }}
        >
          <button
            type="button"
            onClick={() => setFocusedRootId(null)}
            className="bg-transparent border-0 p-0 cursor-pointer"
            style={{ fontSize: '13px', color: 'var(--accent)' }}
          >
            {rootTitle}
          </button>
          {focusedLookup.path.map((p, idx) => (
            <React.Fragment key={p.id}>
              <span>/</span>
              <button
                type="button"
                onClick={() => setFocusedRootId(p.id)}
                className="bg-transparent border-0 p-0 cursor-pointer truncate max-w-[160px]"
                style={{
                  fontSize: '13px',
                  color:
                    idx === focusedLookup.path.length - 1
                      ? 'var(--ink-primary)'
                      : 'var(--ink-secondary)',
                  fontWeight: idx === focusedLookup.path.length - 1 ? 600 : 400,
                }}
              >
                {p.text || '未命名节点'}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}

      {/* Calm utility strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2"
        style={{
          borderBottom: '0.5px solid var(--hairline)',
          fontSize: '13px',
          color: 'var(--ink-secondary)',
        }}
      >
        <span className="tabular-nums">大纲共 {totalNodes} 个节点</span>
        <div className="flex items-center gap-3">
          {onOpenMindMap && (
            <button
              type="button"
              onClick={onOpenMindMap}
              className="inline-flex items-center gap-1 bg-transparent border-0 p-0 cursor-pointer font-medium"
              style={{ fontSize: '13px', color: 'var(--accent)' }}
            >
              <TreeStructure size={15} />
              <span>思维导图</span>
            </button>
          )}
          <button
            type="button"
            onClick={expandAll}
            className="bg-transparent border-0 p-0 cursor-pointer"
            style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
          >
            展开全部
          </button>
          <button
            type="button"
            onClick={collapseToDepthTwo}
            className="bg-transparent border-0 p-0 cursor-pointer"
            style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
          >
            收起深层
          </button>
        </div>
      </div>

      {focusedLookup && (
        <div
          className="font-semibold mb-2"
          style={{ fontSize: '19px', color: 'var(--ink-primary)' }}
        >
          {focusedLookup.node.text || '未命名主题'}
        </div>
      )}

      <div className="space-y-0.5">
        {visibleRoots.map((node) => renderNode(node, 0))}
      </div>

      {editable && (
        <button
          type="button"
          onClick={handleAddRootNode}
          className="mt-3 inline-flex items-center gap-1.5 h-8 px-3 rounded-full border-0 cursor-pointer"
          style={{
            fontSize: '13px',
            background: 'var(--bg-subtle)',
            color: 'var(--ink-secondary)',
          }}
        >
          <Plus size={14} />
          <span>{focusedLookup ? '添加子节点' : '新增要点'}</span>
        </button>
      )}
    </div>
  );
};
