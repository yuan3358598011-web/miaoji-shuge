import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CaretDown,
  CaretRight,
  Plus,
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

export interface ActiveOutlineEditorRef {
  nodeId: string;
  textarea: HTMLTextAreaElement;
  getText: () => string;
  setText: (next: string, selStart?: number, selEnd?: number) => void;
  addChild: () => void;
  indent: () => void;
  outdent: () => void;
  toggleNote: () => void;
  toggleTodo: () => void;
  duplicateNode: () => void;
  deleteNode: () => void;
  undo: () => void;
  redo: () => void;
}

interface OutlineTreeBlockProps {
  items: OutlineNode[];
  rootTitle?: string;
  editable?: boolean;
  hideUtilityBar?: boolean;
  expandSignal?: number;
  collapseSignal?: number;
  onChangeItems?: (next: OutlineNode[]) => void;
  onOpenMindMap?: () => void;
  onActiveEditorChange?: (editor: ActiveOutlineEditorRef | null) => void;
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
 * Isolated IME-safe borderless inline editor row.
 * Holds local draft text during typing/composition so parent tree never re-renders
 * on every Delete or pinyin keystroke.
 */
const InlineNodeTextarea: React.FC<{
  nodeId: string;
  initialText: string;
  isTopBranch: boolean;
  onCommitText: (text: string) => void;
  onStructuralKey: (e: React.KeyboardEvent<HTMLTextAreaElement>, currentText: string) => void;
  onRegisterEditor?: (editor: ActiveOutlineEditorRef | null) => void;
  nodeActions: {
    addChild: () => void;
    indent: () => void;
    outdent: () => void;
    toggleNote: () => void;
    toggleTodo: () => void;
    duplicateNode: () => void;
    deleteNode: () => void;
    undo: () => void;
    redo: () => void;
  };
  onBlurRow: (finalText: string) => void;
}> = ({
  nodeId,
  initialText,
  isTopBranch,
  onCommitText,
  onStructuralKey,
  onRegisterEditor,
  nodeActions,
  onBlurRow,
}) => {
  const [draft, setDraft] = useState(initialText);
  const elRef = useRef<HTMLTextAreaElement | null>(null);
  const composingRef = useRef(false);
  const flushTimerRef = useRef<number | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const actionsRef = useRef(nodeActions);
  actionsRef.current = nodeActions;

  const autoSize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  useEffect(() => {
    setDraft(initialText);
  }, [nodeId, initialText]);

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    el.setSelectionRange(len, len);
    autoSize(el);

    const api: ActiveOutlineEditorRef = {
      nodeId,
      textarea: el,
      getText: () => draftRef.current,
      setText: (next, selStart, selEnd) => {
        draftRef.current = next;
        setDraft(next);
        onCommitText(next);
        requestAnimationFrame(() => {
          if (elRef.current) {
            autoSize(elRef.current);
            if (selStart !== undefined && selEnd !== undefined) {
              elRef.current.focus();
              elRef.current.setSelectionRange(selStart, selEnd);
            }
          }
        });
      },
      addChild: () => actionsRef.current.addChild(),
      indent: () => actionsRef.current.indent(),
      outdent: () => actionsRef.current.outdent(),
      toggleNote: () => actionsRef.current.toggleNote(),
      toggleTodo: () => actionsRef.current.toggleTodo(),
      duplicateNode: () => actionsRef.current.duplicateNode(),
      deleteNode: () => actionsRef.current.deleteNode(),
      undo: () => actionsRef.current.undo(),
      redo: () => actionsRef.current.redo(),
    };
    onRegisterEditor?.(api);
    return () => {
      if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
      onRegisterEditor?.(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodeId]);

  const scheduleFlush = (val: string) => {
    if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
    flushTimerRef.current = window.setTimeout(() => {
      if (!composingRef.current) onCommitText(val);
    }, 520);
  };

  return (
    <textarea
      ref={elRef}
      value={draft}
      rows={1}
      placeholder="输入内容…"
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={(e) => {
        composingRef.current = false;
        const val = e.currentTarget.value;
        draftRef.current = val;
        setDraft(val);
        scheduleFlush(val);
      }}
      onChange={(e) => {
        const val = e.target.value;
        draftRef.current = val;
        setDraft(val);
        autoSize(e.target);
        if (!composingRef.current) {
          scheduleFlush(val);
        }
      }}
      onKeyDown={(e) => {
        if (composingRef.current || e.nativeEvent.isComposing) return;
        if (flushTimerRef.current) {
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        onStructuralKey(e, draftRef.current);
      }}
      onBlur={() => {
        if (flushTimerRef.current) {
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        window.setTimeout(() => {
          onBlurRow(draftRef.current);
        }, 120);
      }}
      className={`w-full bg-transparent border-0 outline-none resize-none p-0 ${
        isTopBranch ? 'font-semibold' : ''
      }`}
      style={{
        lineHeight: 1.78,
        color: 'var(--ink-primary)',
        fontSize: 'inherit',
        fontFamily: 'inherit',
        boxShadow: 'none',
      }}
    />
  );
};

/**
 * Mubu-style collapsible hierarchical outliner with vertical guide lines,
 * zoom/focus breadcrumb navigation, double-grey selection flash,
 * and zero-lag IME-safe borderless inline editing.
 */
export const OutlineTreeBlock: React.FC<OutlineTreeBlockProps> = ({
  items,
  rootTitle = '全部大纲',
  editable = false,
  hideUtilityBar = false,
  expandSignal = 0,
  collapseSignal = 0,
  onChangeItems,
  onOpenMindMap,
  onActiveEditorChange,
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
  const noteInputRef = useRef<HTMLTextAreaElement | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const undoStackRef = useRef<OutlineNode[][]>([]);
  const redoStackRef = useRef<OutlineNode[][]>([]);

  useEffect(() => {
    if (expandSignal > 0) setCollapsedIds(new Set());
  }, [expandSignal]);

  useEffect(() => {
    if (collapseSignal > 0) setCollapsedIds(collectCollapsibleIds(items, 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapseSignal]);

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

  const commit = (next: OutlineNode[], recordHistory = true) => {
    if (recordHistory) {
      undoStackRef.current.push(itemsRef.current);
      if (undoStackRef.current.length > 40) undoStackRef.current.shift();
      redoStackRef.current = [];
    }
    onChangeItems?.(next);
  };

  const handleUndo = () => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    redoStackRef.current.push(itemsRef.current);
    onChangeItems?.(prev);
  };

  const handleRedo = () => {
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push(itemsRef.current);
    onChangeItems?.(next);
  };

  const toggleTodoOnNode = (nodeId: string, currentText?: string) => {
    const base = currentText !== undefined ? updateOutlineNodeText(itemsRef.current, nodeId, currentText) : itemsRef.current;
    const found = findOutlineNode(base, nodeId);
    if (!found) return;
    const t = found.node.text;
    let nextText: string;
    if (/^\[x\]\s/i.test(t)) nextText = t.replace(/^\[x\]\s/i, '');
    else if (/^\[\s?\]\s/.test(t)) nextText = t.replace(/^\[\s?\]\s/, '[x] ');
    else nextText = `[ ] ${t}`;
    commit(updateOutlineNodeText(base, nodeId, nextText));
  };

  const handleStructuralKey = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
    node: OutlineNode,
    currentText: string
  ) => {
    if (!editable || !onChangeItems) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      handleUndo();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')) {
      e.preventDefault();
      handleRedo();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      const updated = currentText !== node.text ? updateOutlineNodeText(items, node.id, currentText) : items;
      const { next, newId } = insertOutlineSiblingAfter(updated, node.id, currentText);
      commit(next);
      setEditingId(newId);
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      const updated = currentText !== node.text ? updateOutlineNodeText(items, node.id, currentText) : items;
      const { next, newId } = insertOutlineChild(updated, node.id, '');
      commit(next);
      setCollapsedIds((prev) => {
        const c = new Set(prev);
        c.delete(node.id);
        return c;
      });
      setEditingId(newId);
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const updated = currentText !== node.text ? updateOutlineNodeText(items, node.id, currentText) : items;
      const { next, newId } = insertOutlineSiblingAfter(updated, node.id, '');
      commit(next);
      setEditingId(newId);
      return;
    }

    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const updated = currentText !== node.text ? updateOutlineNodeText(items, node.id, currentText) : items;
      const next = indentOutlineNode(updated, node.id);
      if (next !== updated) {
        commit(next);
        setEditingId(node.id);
      }
      return;
    }

    if (e.key === 'Tab' && e.shiftKey) {
      e.preventDefault();
      const updated = currentText !== node.text ? updateOutlineNodeText(items, node.id, currentText) : items;
      const next = outdentOutlineNode(updated, node.id);
      if (next !== updated) {
        commit(next);
        setEditingId(node.id);
      }
      return;
    }

    if (e.key === 'Backspace' && currentText.length === 0 && node.children.length === 0) {
      e.preventDefault();
      const { next, focusId } = deleteOutlineNode(items, node.id);
      commit(next);
      setEditingId(focusId);
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      if (currentText !== node.text) {
        commit(updateOutlineNodeText(items, node.id, currentText));
      }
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
        <div className="group flex items-start gap-1.5 py-1 rounded-md">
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
              onClick={() => {
                if (editable) setFocusedRootId(node.id);
              }}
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
              <InlineNodeTextarea
                nodeId={node.id}
                initialText={node.text}
                isTopBranch={isTopBranch}
                onCommitText={(val) => {
                  if (val !== node.text) {
                    commit(updateOutlineNodeText(itemsRef.current, node.id, val));
                  }
                }}
                onStructuralKey={(e, val) => handleStructuralKey(e, node, val)}
                onRegisterEditor={onActiveEditorChange}
                nodeActions={{
                  addChild: () => {
                    const { next, newId } = insertOutlineChild(itemsRef.current, node.id, '');
                    commit(next);
                    setCollapsedIds((prev) => {
                      const c = new Set(prev);
                      c.delete(node.id);
                      return c;
                    });
                    setEditingId(newId);
                  },
                  indent: () => {
                    const next = indentOutlineNode(itemsRef.current, node.id);
                    if (next !== itemsRef.current) commit(next);
                  },
                  outdent: () => {
                    const next = outdentOutlineNode(itemsRef.current, node.id);
                    if (next !== itemsRef.current) commit(next);
                  },
                  toggleNote: () => setEditingNoteId((cur) => (cur === node.id ? null : node.id)),
                  toggleTodo: () => toggleTodoOnNode(node.id),
                  duplicateNode: () => {
                    const found = findOutlineNode(itemsRef.current, node.id);
                    if (!found) return;
                    const { next, newId } = insertOutlineSiblingAfter(itemsRef.current, node.id, found.node.text);
                    commit(next);
                    setEditingId(newId);
                  },
                  deleteNode: () => {
                    const { next, focusId } = deleteOutlineNode(itemsRef.current, node.id);
                    commit(next);
                    setEditingId(focusId);
                  },
                  undo: handleUndo,
                  redo: handleRedo,
                }}
                onBlurRow={(val) => {
                  if (val !== node.text) {
                    commit(updateOutlineNodeText(itemsRef.current, node.id, val));
                  }
                  setEditingId((cur) => (cur === node.id ? null : cur));
                }}
              />
            ) : (
              <div
                onClick={(e) => {
                  if (!editable) return;
                  const sel = window.getSelection()?.toString().trim();
                  if (sel) return;
                  if ((e.target as HTMLElement).closest('[role="button"], button, input[type="checkbox"]')) return;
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
                {(() => {
                  const todoMatch = /^\[([ xX]?)\]\s([\s\S]*)$/.exec(node.text);
                  if (!todoMatch) {
                    return node.text ? renderText(node.id, node.text) : '点击输入内容…';
                  }
                  const checked = todoMatch[1].toLowerCase() === 'x';
                  return (
                    <span className="inline-flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          e.stopPropagation();
                          const nextPrefix = e.target.checked ? '[x] ' : '[ ] ';
                          commit(updateOutlineNodeText(itemsRef.current, node.id, `${nextPrefix}${todoMatch[2]}`));
                        }}
                        className="mt-[5px] accent-[var(--accent)] cursor-pointer shrink-0"
                      />
                      <span style={{ textDecoration: checked ? 'line-through' : 'none', opacity: checked ? 0.6 : 1 }}>
                        {renderText(node.id, todoMatch[2])}
                      </span>
                    </span>
                  );
                })()}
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

            {isEditingNote ? (
              <textarea
                ref={noteInputRef}
                value={node.note ?? ''}
                rows={2}
                placeholder="添加备注或解释说明（留空保存即清除）"
                onChange={(e) => commit(updateOutlineNodeNote(itemsRef.current, node.id, e.target.value))}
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
          </div>
        </div>

        {hasChildren && (
          <div className="outline-children-wrap" data-expanded={isCollapsed ? 'false' : 'true'}>
            <div className="outline-children-inner">
              {!isCollapsed && (
                <div
                  className="ml-[9px] pl-3.5"
                  style={{ borderLeft: '1px solid var(--hairline)' }}
                >
                  {node.children.map((child) => renderNode(child, depth + 1))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={hideUtilityBar ? 'my-2' : 'my-4'} onClick={(e) => e.stopPropagation()}>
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

      {!hideUtilityBar && (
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
      )}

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

      {editable && !hideUtilityBar && (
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
