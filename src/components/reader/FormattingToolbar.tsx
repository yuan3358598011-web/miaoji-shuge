import React from 'react';
import {
  TextB,
  TextUnderline,
  TextStrikethrough,
  HighlighterCircle,
  Table as TableIcon,
  Plus,
} from '@phosphor-icons/react';

export type InlineFormatAction =
  | { type: 'bold' }
  | { type: 'underline' }
  | { type: 'strike' }
  | { type: 'highlight' }
  | { type: 'size'; size: 'sm' | 'lg' }
  | { type: 'color'; color: 'default' | 'teal' | 'crimson' | 'amber' }
  | { type: 'insertTable'; rows: number; cols: number };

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
 * Compact single-row floating formatting bar shown when unlocked and editing/selecting.
 * Strict Hallmark Option C styling: solid warm paper surface, 1px hairline border, no blur.
 */
export const FormattingToolbar: React.FC<FormattingToolbarProps> = ({
  visible,
  onAction,
}) => {
  const [tableMenuOpen, setTableMenuOpen] = React.useState(false);
  const [tableRows, setTableRows] = React.useState(3);
  const [tableCols, setTableCols] = React.useState(3);

  if (!visible) return null;

  return (
    <div
      className="fixed left-1/2 -translate-x-1/2 bottom-20 z-40 flex flex-col items-center gap-2 max-w-[96vw]"
      style={{ fontFamily: 'var(--font-sans)' }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {tableMenuOpen && (
        <div
          className="flex items-center gap-3 px-3.5 py-2 rounded-full"
          style={{
            background: 'var(--bg-surface)',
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
            style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '13px' }}
          >
            <Plus size={12} />
            <span>行</span>
          </button>
          <button
            type="button"
            onClick={() => setTableCols((c) => Math.min(8, c + 1))}
            className="inline-flex items-center gap-0.5 h-7 px-2 rounded-full border-0 cursor-pointer"
            style={{ background: 'var(--bg-subtle)', color: 'var(--ink-primary)', fontSize: '13px' }}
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

      <div
        className="flex items-center gap-0.5 px-2 h-11 rounded-full overflow-x-auto no-scrollbar max-w-full"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--hairline)',
        }}
      >
        <button
          type="button"
          onClick={() => onAction({ type: 'bold' })}
          aria-label="加粗"
          title="加粗 (**文字**)"
          className="w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          style={{ color: 'var(--ink-primary)' }}
        >
          <TextB size={17} />
        </button>
        <button
          type="button"
          onClick={() => onAction({ type: 'underline' })}
          aria-label="下划线"
          title="下划线"
          className="w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          style={{ color: 'var(--ink-primary)' }}
        >
          <TextUnderline size={17} />
        </button>
        <button
          type="button"
          onClick={() => onAction({ type: 'strike' })}
          aria-label="删除线"
          title="删除线"
          className="w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          style={{ color: 'var(--ink-primary)' }}
        >
          <TextStrikethrough size={17} />
        </button>

        <span className="w-px h-4 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

        <button
          type="button"
          onClick={() => onAction({ type: 'size', size: 'sm' })}
          aria-label="小号字"
          title="小号注记"
          className="px-2 h-8 rounded-full border-0 bg-transparent cursor-pointer shrink-0 font-medium"
          style={{ color: 'var(--ink-secondary)', fontSize: '13px' }}
        >
          小
        </button>
        <button
          type="button"
          onClick={() => onAction({ type: 'size', size: 'lg' })}
          aria-label="大号字"
          title="大号强调"
          className="px-2 h-8 rounded-full border-0 bg-transparent cursor-pointer shrink-0 font-semibold"
          style={{ color: 'var(--ink-primary)', fontSize: '15px' }}
        >
          大
        </button>

        <span className="w-px h-4 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

        {COLOR_DOTS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => onAction({ type: 'color', color: c.id })}
            aria-label={`文字颜色 ${c.label}`}
            title={`文字色：${c.label}`}
            className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          >
            <span
              className="w-3.5 h-3.5 rounded-full block"
              style={{ background: c.color, border: '1px solid var(--hairline)' }}
            />
          </button>
        ))}

        <span className="w-px h-4 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

        <button
          type="button"
          onClick={() => onAction({ type: 'highlight' })}
          aria-label="背景高亮并设为重点"
          title="荧光背景（自动同步为重点）"
          className="inline-flex items-center gap-1 px-2.5 h-8 rounded-full border-0 cursor-pointer shrink-0 font-medium"
          style={{
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            fontSize: '13px',
          }}
        >
          <HighlighterCircle size={16} />
          <span>高亮</span>
        </button>

        <button
          type="button"
          onClick={() => setTableMenuOpen((v) => !v)}
          aria-label="插入表格"
          title="插入 Markdown 表格"
          className="w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
          style={{ color: tableMenuOpen ? 'var(--accent)' : 'var(--ink-secondary)' }}
        >
          <TableIcon size={17} />
        </button>
      </div>
    </div>
  );
};
