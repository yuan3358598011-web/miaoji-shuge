import React from 'react';
import {
  TextB,
  TextItalic,
  TextUnderline,
  TextStrikethrough,
  HighlighterCircle,
  Eraser,
  Table as TableIcon,
  Plus,
  NotePencil,
  ArrowElbowDownRight,
  ArrowBendUpLeft,
  CheckSquare,
  Code,
  Hash,
  Copy,
  Trash,
  ArrowCounterClockwise,
  ArrowClockwise,
  LinkSimple,
} from '@phosphor-icons/react';

export type InlineFormatAction =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'underline' }
  | { type: 'strike' }
  | { type: 'highlight' }
  | { type: 'code' }
  | { type: 'wikilink' }
  | { type: 'clearFormat' }
  | { type: 'size'; size: 'sm' | 'lg' }
  | { type: 'color'; color: 'default' | 'teal' | 'crimson' | 'amber' }
  | { type: 'insertTable'; rows: number; cols: number }
  | { type: 'addChild' }
  | { type: 'toggleNote' }
  | { type: 'indent' }
  | { type: 'outdent' }
  | { type: 'toggleTodo' }
  | { type: 'insertTag' }
  | { type: 'duplicateNode' }
  | { type: 'deleteNode' }
  | { type: 'undo' }
  | { type: 'redo' };

interface FormattingToolbarProps {
  visible: boolean;
  onAction: (action: InlineFormatAction) => void;
  onClose?: () => void;
}

const COLOR_DOTS: Array<{ id: 'default' | 'teal' | 'crimson' | 'amber'; label: string; color: string }> = [
  { id: 'default', label: '墨黑', color: 'var(--ink-primary)' },
  { id: 'teal', label: '黛青', color: 'var(--fmt-teal)' },
  { id: 'crimson', label: '朱砂', color: 'var(--fmt-crimson)' },
  { id: 'amber', label: '琥珀', color: 'var(--fmt-amber)' },
];

/**
 * Full Mubu-parity+ two-row animated formatting & outline toolbar.
 * Uses CSS grid-row + damped spring pop transition so lock/unlock animates smoothly.
 */
export const FormattingToolbar: React.FC<FormattingToolbarProps> = ({
  visible,
  onAction,
}) => {
  const [tableMenuOpen, setTableMenuOpen] = React.useState(false);
  const [tableRows, setTableRows] = React.useState(3);
  const [tableCols, setTableCols] = React.useState(3);

  React.useEffect(() => {
    if (!visible) setTableMenuOpen(false);
  }, [visible]);

  const iconBtnClass =
    'w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0 hover:bg-black/5';

  return (
    <div
      className="toolbar-collapse-wrap w-full"
      data-open={visible ? 'true' : 'false'}
      aria-hidden={!visible}
      style={{ touchAction: 'manipulation' }}
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => e.preventDefault()}
    >
      <div className="toolbar-collapse-inner">
        <div
          className="w-full flex flex-col items-center gap-1 pt-1.5 pb-0.5"
          style={{
            fontFamily: 'var(--font-sans)',
            borderTop: '0.5px solid var(--hairline)',
          }}
        >
          {/* Row 1: Rich text formatting (Mubu parity+) */}
          <div className="flex items-center gap-0.5 px-1 h-8 overflow-x-auto no-scrollbar max-w-full">
            <button type="button" onClick={() => onAction({ type: 'bold' })} aria-label="加粗" title="加粗 (**文字**)" className={iconBtnClass} style={{ color: 'var(--ink-primary)' }}>
              <TextB size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'italic' })} aria-label="斜体" title="斜体 (*文字*)" className={iconBtnClass} style={{ color: 'var(--ink-primary)' }}>
              <TextItalic size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'underline' })} aria-label="下划线" title="下划线" className={iconBtnClass} style={{ color: 'var(--ink-primary)' }}>
              <TextUnderline size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'strike' })} aria-label="删除线" title="删除线" className={iconBtnClass} style={{ color: 'var(--ink-primary)' }}>
              <TextStrikethrough size={16} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button type="button" onClick={() => onAction({ type: 'size', size: 'sm' })} aria-label="小号字" title="小号注记" className="px-1.5 h-7 rounded-full border-0 bg-transparent cursor-pointer shrink-0 font-medium" style={{ color: 'var(--ink-secondary)', fontSize: '13px' }}>
              小
            </button>
            <button type="button" onClick={() => onAction({ type: 'size', size: 'lg' })} aria-label="大号字" title="大号强调" className="px-1.5 h-7 rounded-full border-0 bg-transparent cursor-pointer shrink-0 font-semibold" style={{ color: 'var(--ink-primary)', fontSize: '15px' }}>
              大
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            {COLOR_DOTS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onAction({ type: 'color', color: c.id })}
                aria-label={`文字颜色 ${c.label}`}
                title={`文字色：${c.label}`}
                className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
              >
                <span className="w-3.5 h-3.5 rounded-full block" style={{ background: c.color, border: '1px solid var(--hairline)' }} />
              </button>
            ))}

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button
              type="button"
              onClick={() => onAction({ type: 'highlight' })}
              aria-label="背景高亮并设为重点"
              title="荧光背景（自动同步为重点）"
              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full border-0 cursor-pointer shrink-0 font-medium"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)', fontSize: '13px' }}
            >
              <HighlighterCircle size={15} />
              <span>高亮</span>
            </button>

            <button type="button" onClick={() => onAction({ type: 'clearFormat' })} aria-label="清除格式" title="清除选中文本或当前节点格式" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <Eraser size={16} />
            </button>
          </div>

          {/* Row 2: Mubu-parity+ outline node & block actions (replaces cluttered per-node action row) */}
          <div className="flex items-center gap-0.5 px-1 h-8 overflow-x-auto no-scrollbar max-w-full">
            <button type="button" onClick={() => onAction({ type: 'addChild' })} aria-label="添加子节点" title="添加子节点 (Ctrl+Enter)" className={iconBtnClass} style={{ color: 'var(--accent)' }}>
              <Plus size={16} weight="bold" />
            </button>
            <button type="button" onClick={() => onAction({ type: 'indent' })} aria-label="缩进" title="缩进为子节点 (Tab)" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowElbowDownRight size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'outdent' })} aria-label="提升" title="提升层级 (Shift+Tab)" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowBendUpLeft size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'toggleNote' })} aria-label="备注" title="添加/编辑备注描述" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <NotePencil size={16} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button type="button" onClick={() => onAction({ type: 'toggleTodo' })} aria-label="待办" title="切换待办复选框" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <CheckSquare size={16} />
            </button>
            <button
              type="button"
              onClick={() => setTableMenuOpen((v) => !v)}
              aria-label="插入表格"
              title="插入 Markdown 表格"
              className={iconBtnClass}
              style={{ color: tableMenuOpen ? 'var(--accent)' : 'var(--ink-secondary)' }}
            >
              <TableIcon size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'code' })} aria-label="行内代码" title="行内代码 / 公式" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <Code size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'insertTag' })} aria-label="插入标签" title="插入 #标签" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <Hash size={16} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'wikilink' })} aria-label="插入双链" title="双链跳转 ([[概念]])" className={iconBtnClass} style={{ color: 'var(--fmt-link)' }}>
              <LinkSimple size={16} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button type="button" onClick={() => onAction({ type: 'duplicateNode' })} aria-label="复制节点" title="复制节点 (Ctrl+D)" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <Copy size={15} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'deleteNode' })} aria-label="删除节点" title="删除当前节点" className={iconBtnClass} style={{ color: 'var(--danger)' }}>
              <Trash size={15} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button type="button" onClick={() => onAction({ type: 'undo' })} aria-label="撤销" title="撤销 (Ctrl+Z)" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowCounterClockwise size={15} />
            </button>
            <button type="button" onClick={() => onAction({ type: 'redo' })} aria-label="重做" title="重做 (Ctrl+Shift+Z)" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowClockwise size={15} />
            </button>
          </div>

          {tableMenuOpen && (
            <div
              className="flex items-center gap-3 px-3.5 py-1.5 mb-1 rounded-full animate-pop-in"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--hairline)',
                fontSize: '13px',
                color: 'var(--ink-primary)',
              }}
            >
              <span className="tabular-nums">
                {tableRows} 行 {tableCols} 列
              </span>
              <button
                type="button"
                onClick={() => setTableRows((r) => Math.min(10, r + 1))}
                className="inline-flex items-center gap-0.5 h-7 px-2 rounded-full border-0 cursor-pointer"
                style={{ background: 'var(--bg-surface)', color: 'var(--ink-primary)', fontSize: '13px' }}
              >
                <Plus size={12} />
                <span>行</span>
              </button>
              <button
                type="button"
                onClick={() => setTableCols((c) => Math.min(8, c + 1))}
                className="inline-flex items-center gap-0.5 h-7 px-2 rounded-full border-0 cursor-pointer"
                style={{ background: 'var(--bg-surface)', color: 'var(--ink-primary)', fontSize: '13px' }}
              >
                <Plus size={12} />
                <span>列</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onAction({ type: 'insertTable', rows: tableRows, cols: tableCols });
                  setTableMenuOpen(false);
                }}
                className="h-7 px-3 rounded-full border-0 cursor-pointer font-medium"
                style={{ background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: '13px' }}
              >
                插入
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
