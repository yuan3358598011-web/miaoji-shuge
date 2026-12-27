import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Minus,
  Plus,
  ArrowsIn,
  Trash,
  PencilSimple,
  ListBullets,
  HighlighterCircle,
} from '@phosphor-icons/react';
import type { Highlight, OutlineNode } from '../../core/domain/types';
import {
  deleteOutlineNode,
  findOutlineNode,
  insertOutlineChild,
  insertOutlineSiblingAfter,
  updateOutlineNodeText,
} from '../../core/connectors/outlineTree';

interface MindMapViewProps {
  rootTitle: string;
  items: OutlineNode[];
  highlights?: Highlight[];
  reciteMode?: boolean;
  locked?: boolean;
  onChangeItems: (next: OutlineNode[]) => void;
  onToggleNodeHighlight?: (nodeId: string, text: string) => void;
  onSwitchToOutline: () => void;
}

interface LayoutNode {
  id: string;
  text: string;
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
  childCount: number;
  collapsed: boolean;
  isRoot?: boolean;
  parentId?: string;
}

interface LayoutEdge {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

function estimateNodeWidth(text: string, isRoot: boolean): number {
  const display = (text || '未命名').slice(0, 26);
  let units = 0;
  for (const ch of display) {
    units += /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? 14 : 8;
  }
  return Math.max(92, Math.min(280, units + (isRoot ? 40 : 28)));
}

function truncateLabel(text: string, maxChars = 24): string {
  const clean = text.trim() || '未命名节点';
  return clean.length > maxChars ? `${clean.slice(0, maxChars)}…` : clean;
}

function computeHorizontalTree(
  rootTitle: string,
  items: OutlineNode[],
  collapsedIds: Set<string>
): { nodes: LayoutNode[]; edges: LayoutEdge[]; minY: number; maxY: number; maxX: number } {
  const V_GAP = 16;
  const H_GAP = 56;
  const NODE_H = 38;
  const ROOT_H = 44;

  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];

  const measureHeight = (node: OutlineNode): number => {
    if (node.children.length === 0 || collapsedIds.has(node.id)) return NODE_H;
    const sum = node.children.reduce((acc, c) => acc + measureHeight(c), 0);
    return Math.max(NODE_H, sum + V_GAP * (node.children.length - 1));
  };

  const rootWidth = estimateNodeWidth(rootTitle, true);
  const totalHeight =
    items.length === 0
      ? ROOT_H
      : items.reduce((acc, c) => acc + measureHeight(c), 0) + V_GAP * (items.length - 1);

  const rootCenterY = totalHeight / 2;
  nodes.push({
    id: '__root__',
    text: rootTitle,
    depth: 0,
    x: 24,
    y: rootCenterY - ROOT_H / 2,
    width: rootWidth,
    height: ROOT_H,
    childCount: items.length,
    collapsed: false,
    isRoot: true,
  });

  let maxX = 24 + rootWidth;
  let minY = rootCenterY - ROOT_H / 2;
  let maxY = rootCenterY + ROOT_H / 2;

  const placeChildren = (
    children: OutlineNode[],
    parentX: number,
    parentRight: number,
    parentCenterY: number,
    parentId: string,
    depth: number,
    startY: number
  ) => {
    let cursorY = startY;
    for (const child of children) {
      const subH = measureHeight(child);
      const centerY = cursorY + subH / 2;
      const w = estimateNodeWidth(child.text, false);
      const x = parentRight + H_GAP;
      const y = centerY - NODE_H / 2;
      const isCollapsed = child.children.length > 0 && collapsedIds.has(child.id);

      nodes.push({
        id: child.id,
        text: child.text,
        depth,
        x,
        y,
        width: w,
        height: NODE_H,
        childCount: child.children.length,
        collapsed: isCollapsed,
        parentId,
      });

      edges.push({
        fromX: parentRight || parentX,
        fromY: parentCenterY,
        toX: x,
        toY: centerY,
      });

      if (x + w > maxX) maxX = x + w;
      if (y < minY) minY = y;
      if (y + NODE_H > maxY) maxY = y + NODE_H;

      if (child.children.length > 0 && !isCollapsed) {
        const innerSum =
          child.children.reduce((acc, c) => acc + measureHeight(c), 0) +
          V_GAP * (child.children.length - 1);
        placeChildren(
          child.children,
          x,
          x + w,
          centerY,
          child.id,
          depth + 1,
          centerY - innerSum / 2
        );
      }

      cursorY += subH + V_GAP;
    }
  };

  if (items.length > 0) {
    placeChildren(items, 24, 24 + rootWidth, rootCenterY, '__root__', 1, 0);
  }

  return { nodes, edges, minY, maxY, maxX };
}

/**
 * Restrained horizontal SVG MindMap view matching Mubu interaction logic
 * with direct highlight visualization, cloze masking, double-grey selection flash,
 * pan/zoom, collapse/expand, and Enter/Tab/F2 editing.
 */
export const MindMapView: React.FC<MindMapViewProps> = ({
  rootTitle,
  items,
  highlights = [],
  reciteMode = false,
  locked = false,
  onChangeItems,
  onToggleNodeHighlight,
  onSwitchToOutline,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => {
    const ids = new Set<string>();
    const walk = (list: OutlineNode[], depth: number) => {
      for (const n of list) {
        if (n.children.length > 0 && depth >= 1) ids.add(n.id);
        walk(n.children, depth + 1);
      }
    };
    if (items.length > 6) walk(items, 0);
    return ids;
  });
  const [selectedId, setSelectedId] = useState<string | null>(items[0]?.id ?? null);
  const [flashingId, setFlashingId] = useState<string | null>(null);
  const [flashTick, setFlashTick] = useState(0);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [pan, setPan] = useState({ x: 32, y: 40 });
  const [zoom, setZoom] = useState(1);
  const dragState = useRef<{ active: boolean; startX: number; startY: number; originX: number; originY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const highlightedByBlock = useMemo(() => {
    const map = new Map<string, Highlight[]>();
    for (const h of highlights) {
      const list = map.get(h.blockId) ?? [];
      list.push(h);
      map.set(h.blockId, list);
    }
    return map;
  }, [highlights]);

  const layout = useMemo(
    () => computeHorizontalTree(rootTitle, items, collapsedIds),
    [rootTitle, items, collapsedIds]
  );

  const resetView = () => {
    const el = containerRef.current;
    if (!el) {
      setPan({ x: 32, y: 40 });
      setZoom(1);
      return;
    }
    const contentH = Math.max(120, layout.maxY - layout.minY + 80);
    const contentW = Math.max(240, layout.maxX + 80);
    const fitScale = Math.min(
      1.1,
      Math.max(0.45, Math.min(el.clientWidth / contentW, el.clientHeight / contentH))
    );
    setZoom(fitScale);
    setPan({
      x: 24,
      y: Math.max(24, (el.clientHeight - contentH * fitScale) / 2 - layout.minY * fitScale + 12),
    });
  };

  useEffect(() => {
    resetView();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rootTitle]);

  const triggerFlash = (nodeId: string) => {
    setFlashingId(nodeId);
    setFlashTick((t) => t + 1);
  };

  const beginEdit = (nodeId: string) => {
    if (locked || reciteMode || nodeId === '__root__') return;
    const found = findOutlineNode(items, nodeId);
    if (!found) return;
    setSelectedId(nodeId);
    setEditingId(nodeId);
    setEditDraft(found.node.text);
  };

  const commitEdit = () => {
    if (!editingId) return;
    onChangeItems(updateOutlineNodeText(items, editingId, editDraft.trim()));
    setEditingId(null);
  };

  const addSibling = () => {
    if (locked || reciteMode) return;
    if (!selectedId || selectedId === '__root__') {
      const id = `on-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      onChangeItems([...items, { id, text: '', children: [] }]);
      setSelectedId(id);
      setEditingId(id);
      setEditDraft('');
      return;
    }
    const { next, newId } = insertOutlineSiblingAfter(items, selectedId, '');
    onChangeItems(next);
    setSelectedId(newId);
    setEditingId(newId);
    setEditDraft('');
  };

  const addChild = () => {
    if (locked || reciteMode) return;
    if (!selectedId || selectedId === '__root__') {
      addSibling();
      return;
    }
    const { next, newId } = insertOutlineChild(items, selectedId, '');
    onChangeItems(next);
    setCollapsedIds((prev) => {
      const c = new Set(prev);
      c.delete(selectedId);
      return c;
    });
    setSelectedId(newId);
    setEditingId(newId);
    setEditDraft('');
  };

  const removeSelected = () => {
    if (locked || reciteMode || !selectedId || selectedId === '__root__') return;
    const { next, focusId } = deleteOutlineNode(items, selectedId);
    onChangeItems(next);
    setSelectedId(focusId);
    setEditingId(null);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingId || locked || reciteMode) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (!selectedId) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        addSibling();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        addChild();
      } else if (e.key === 'F2') {
        e.preventDefault();
        beginEdit(selectedId);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        removeSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedNode = selectedId && selectedId !== '__root__' ? findOutlineNode(items, selectedId)?.node : null;
  const selectedHasHl = selectedId ? (highlightedByBlock.get(selectedId)?.length ?? 0) > 0 : false;

  return (
    <div
      ref={containerRef}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button, input, [data-node="true"]')) return;
        dragState.current = {
          active: true,
          startX: e.clientX,
          startY: e.clientY,
          originX: pan.x,
          originY: pan.y,
        };
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragState.current.active) return;
        setPan({
          x: dragState.current.originX + (e.clientX - dragState.current.startX),
          y: dragState.current.originY + (e.clientY - dragState.current.startY),
        });
      }}
      onPointerUp={() => {
        dragState.current.active = false;
      }}
      onWheel={(e) => {
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
          e.preventDefault();
          setZoom((z) => Math.max(0.35, Math.min(2, z * (e.deltaY < 0 ? 1.08 : 0.92))));
        }
      }}
      className="relative w-full overflow-hidden rounded-2xl select-none cursor-grab active:cursor-grabbing"
      style={{
        height: 'min(72vh, 640px)',
        background: 'var(--bg-surface)',
        border: '1px solid var(--hairline)',
      }}
    >
      <svg
        width="100%"
        height="100%"
        role="img"
        aria-label={`${rootTitle} 思维导图`}
        className="block"
        style={{ touchAction: 'none' }}
      >
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {layout.edges.map((edge, idx) => {
            const mx = edge.fromX + (edge.toX - edge.fromX) * 0.5;
            const d = `M ${edge.fromX} ${edge.fromY} C ${mx} ${edge.fromY}, ${mx} ${edge.toY}, ${edge.toX} ${edge.toY}`;
            return (
              <path
                key={idx}
                d={d}
                fill="none"
                stroke="var(--ink-tertiary)"
                strokeOpacity={0.45}
                strokeWidth={1.25}
              />
            );
          })}

          {layout.nodes.map((node) => {
            const isSelected = selectedId === node.id;
            const isEditing = editingId === node.id;
            const isFlashing = flashingId === node.id;
            const nodeHls = highlightedByBlock.get(node.id) ?? [];
            const hasHl = nodeHls.length > 0;
            const isMasked = reciteMode && hasHl && !revealedIds.has(node.id);
            const r = node.isRoot ? 10 : 8;

            return (
              <g
                key={isFlashing ? `${node.id}-f-${flashTick}` : node.id}
                data-node="true"
                transform={`translate(${node.x}, ${node.y})`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedId(node.id);
                  triggerFlash(node.id);
                  if (reciteMode && hasHl) {
                    setRevealedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(node.id)) next.delete(node.id);
                      else next.add(node.id);
                      return next;
                    });
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  beginEdit(node.id);
                }}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  x={0}
                  y={0}
                  width={node.width}
                  height={node.height}
                  rx={r}
                  className={isFlashing ? 'animate-node-flash' : undefined}
                  fill={
                    node.isRoot
                      ? 'var(--accent)'
                      : isMasked
                        ? 'var(--cloze-bg)'
                        : hasHl
                          ? 'var(--hl-import-bg)'
                          : isSelected
                            ? 'var(--accent-soft)'
                            : 'var(--bg-canvas)'
                  }
                  stroke={
                    isSelected
                      ? 'var(--accent)'
                      : isMasked
                        ? 'var(--cloze-border)'
                        : hasHl
                          ? 'var(--hl-import-line)'
                          : node.isRoot
                            ? 'var(--accent)'
                            : 'var(--hairline)'
                  }
                  strokeWidth={isSelected ? 1.5 : 1}
                />

                {/* Restrained left accent marker for highlighted nodes */}
                {!node.isRoot && hasHl && (
                  <rect
                    x={3}
                    y={8}
                    width={3}
                    height={node.height - 16}
                    rx={1.5}
                    fill={nodeHls[0]?.source === 'ai' ? 'var(--hl-ai-line)' : nodeHls[0]?.source === 'rule' ? 'var(--hl-rule-line)' : 'var(--hl-import-line)'}
                  />
                )}

                {!isEditing && (
                  <text
                    x={node.width / 2}
                    y={node.height / 2 + 5}
                    textAnchor="middle"
                    style={{
                      fontSize: node.isRoot ? '15px' : '13px',
                      fontWeight: node.isRoot || node.depth === 1 ? 600 : 400,
                      fill: isMasked
                        ? 'var(--ink-secondary)'
                        : node.isRoot
                          ? 'var(--accent-ink)'
                          : 'var(--ink-primary)',
                      fontFamily: 'var(--font-sans)',
                      pointerEvents: 'none',
                    }}
                  >
                    {isMasked ? '点击显隐重点' : truncateLabel(node.text, node.isRoot ? 18 : 22)}
                  </text>
                )}

                {isEditing && (
                  <foreignObject x={4} y={3} width={node.width - 8} height={node.height - 6}>
                    <input
                      autoFocus
                      value={editDraft}
                      onChange={(e) => setEditDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitEdit();
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      onBlur={commitEdit}
                      style={{
                        width: '100%',
                        height: '100%',
                        border: 'none',
                        outline: 'none',
                        background: 'transparent',
                        textAlign: 'center',
                        fontSize: '13px',
                        color: 'var(--ink-primary)',
                        fontFamily: 'var(--font-sans)',
                      }}
                    />
                  </foreignObject>
                )}

                {!node.isRoot && node.childCount > 0 && (
                  <g
                    transform={`translate(${node.width + 12}, ${node.height / 2})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapse(node.id);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <circle
                      r={10}
                      fill={node.collapsed ? 'var(--accent)' : 'var(--bg-subtle)'}
                      stroke="var(--hairline)"
                      strokeWidth={0.75}
                    />
                    <text
                      y={4}
                      textAnchor="middle"
                      style={{
                        fontSize: '13px',
                        fontFamily: 'var(--font-sans)',
                        fill: node.collapsed ? 'var(--accent-ink)' : 'var(--ink-secondary)',
                      }}
                    >
                      {node.collapsed ? node.childCount : '−'}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
      </svg>

      <button
        type="button"
        onClick={onSwitchToOutline}
        className="liquid-glass absolute top-3 left-3 h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 cursor-pointer border-0"
        style={{ fontSize: '13px', color: 'var(--ink-primary)', fontFamily: 'var(--font-sans)' }}
      >
        <ListBullets size={16} />
        <span>返回大纲</span>
      </button>

      <div
        className="liquid-glass absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 h-10 rounded-full max-w-[96%] overflow-x-auto no-scrollbar"
        style={{ fontFamily: 'var(--font-sans)', fontSize: '13px' }}
      >
        {!locked && !reciteMode && (
          <>
            <button
              type="button"
              onClick={addSibling}
              className="px-2.5 h-8 rounded-full border-0 bg-transparent cursor-pointer whitespace-nowrap"
              style={{ color: 'var(--ink-primary)' }}
              title="新增同级节点（Enter）"
            >
              + 同级
            </button>
            <button
              type="button"
              onClick={addChild}
              className="px-2.5 h-8 rounded-full border-0 bg-transparent cursor-pointer whitespace-nowrap"
              style={{ color: 'var(--accent)', fontWeight: 500 }}
              title="新增子节点（Tab）"
            >
              + 子节点
            </button>
          </>
        )}
        {selectedNode && onToggleNodeHighlight && (
          <button
            type="button"
            onClick={() => onToggleNodeHighlight(selectedNode.id, selectedNode.text)}
            className="inline-flex items-center gap-1 px-2.5 h-8 rounded-full border-0 bg-transparent cursor-pointer whitespace-nowrap"
            style={{ color: selectedHasHl ? 'var(--hl-import-line)' : 'var(--ink-secondary)' }}
            title={selectedHasHl ? '取消节点重点' : '设为重点'}
          >
            <HighlighterCircle size={15} weight={selectedHasHl ? 'fill' : 'regular'} />
            <span>{selectedHasHl ? '取消重点' : '设为重点'}</span>
          </button>
        )}
        {selectedNode && !locked && !reciteMode && (
          <>
            <button
              type="button"
              onClick={() => beginEdit(selectedNode.id)}
              aria-label="编辑节点"
              className="w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <PencilSimple size={15} />
            </button>
            <button
              type="button"
              onClick={removeSelected}
              aria-label="删除节点"
              className="w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
              style={{ color: 'var(--danger)' }}
            >
              <Trash size={15} />
            </button>
          </>
        )}
        <span className="w-px h-4 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.35, z - 0.15))}
          aria-label="缩小"
          className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          style={{ color: 'var(--ink-secondary)' }}
        >
          <Minus size={14} />
        </button>
        <span className="tabular-nums min-w-[40px] text-center" style={{ color: 'var(--ink-secondary)' }}>
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(2, z + 0.15))}
          aria-label="放大"
          className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          style={{ color: 'var(--ink-secondary)' }}
        >
          <Plus size={14} />
        </button>
        <button
          type="button"
          onClick={resetView}
          aria-label="适应画布"
          className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          style={{ color: 'var(--ink-secondary)' }}
        >
          <ArrowsIn size={14} />
        </button>
      </div>
    </div>
  );
};
