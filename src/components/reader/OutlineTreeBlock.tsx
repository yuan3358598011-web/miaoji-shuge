import React, { useMemo, useState } from 'react';
import { CaretDown, CaretRight } from '@phosphor-icons/react';
import type { OutlineNode } from '../../core/domain/types';

interface OutlineTreeBlockProps {
  items: OutlineNode[];
  renderText: (blockId: string, text: string) => React.ReactNode;
  onMouseUpText?: (blockId: string, text: string) => void;
}

function countOutlineNodes(nodes: OutlineNode[]): number {
  let count = 0;
  const walk = (list: OutlineNode[]) => {
    for (const n of list) {
      count += 1;
      if (n.children.length > 0) walk(n.children);
    }
  };
  walk(nodes);
  return count;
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
 * Mubu-style collapsible hierarchical outliner with vertical guide lines.
 * Automatically folds depth >= 2 for large outlines (>150 nodes) to stay 60fps.
 */
export const OutlineTreeBlock: React.FC<OutlineTreeBlockProps> = ({
  items,
  renderText,
  onMouseUpText,
}) => {
  const totalNodes = useMemo(() => countOutlineNodes(items), [items]);
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() =>
    totalNodes > 150 ? collectCollapsibleIds(items, 2) : new Set()
  );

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

  const renderNode = (node: OutlineNode, depth: number): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isCollapsed = hasChildren && collapsedIds.has(node.id);
    const isTopBranch = depth === 0 && hasChildren;

    return (
      <div key={node.id} className="select-text">
        <div className="flex items-start gap-1.5 py-1">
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
            <span
              aria-hidden="true"
              className="mt-[13px] w-5 flex items-center justify-center shrink-0"
            >
              <span
                className="w-1.5 h-1.5 rounded-full block"
                style={{ background: 'var(--ink-tertiary)', opacity: 0.55 }}
              />
            </span>
          )}

          <div className="flex-1 min-w-0">
            <div
              onMouseUp={() => onMouseUpText?.(node.id, node.text)}
              className={isTopBranch ? 'font-semibold' : ''}
              style={{
                lineHeight: 1.78,
                color: 'var(--ink-primary)',
              }}
            >
              {renderText(node.id, node.text)}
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
            {node.note && (
              <div
                className="mt-0.5 leading-relaxed"
                style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}
              >
                {node.note}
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
    <div className="my-4">
      <div
        className="flex items-center justify-between gap-2 pb-2 mb-2"
        style={{ borderBottom: '0.5px solid var(--hairline)', fontSize: '13px', color: 'var(--ink-secondary)' }}
      >
        <span className="tabular-nums">大纲共 {totalNodes} 个节点</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={expandAll}
            className="bg-transparent border-0 p-0 cursor-pointer"
            style={{ fontSize: '13px', color: 'var(--accent)' }}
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

      <div className="space-y-0.5">
        {items.map((node) => renderNode(node, 0))}
      </div>
    </div>
  );
};
