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
  DotsThree,
  Cards,
  StackSimple,
  TreeStructure,
} from '@phosphor-icons/react';

export type HighlightSwatch = 'amber' | 'teal' | 'crimson' | 'slate';
export type TextSizeTier = 'sm' | 'base' | 'md' | 'lg' | 'xl';

export interface ActiveFormatState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  wikilink: boolean;
  size: TextSizeTier;
  color: 'default' | 'teal' | 'crimson' | 'amber';
  highlight: HighlightSwatch | null;
  hasSelection: boolean;
  hasStructuralActions: boolean;
}

export const DEFAULT_ACTIVE_FORMATS: ActiveFormatState = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  code: false,
  wikilink: false,
  size: 'base',
  color: 'default',
  highlight: null,
  hasSelection: false,
  hasStructuralActions: false,
};

let lastToolbarTapAt = 0;
let toolbarOverlayOpen = false;
export function markToolbarTap(): void {
  lastToolbarTapAt = Date.now();
}
export function isToolbarTapRecent(ms = 450): boolean {
  return Date.now() - lastToolbarTapAt < ms;
}
export function setToolbarOverlayOpen(open: boolean): void {
  toolbarOverlayOpen = open;
  if (!open) {
    lastToolbarTapAt = Date.now();
  }
}
export function isToolbarOverlayOpen(): boolean {
  return toolbarOverlayOpen;
}

export type InlineFormatAction =
  | { type: 'bold' }
  | { type: 'italic' }
  | { type: 'underline' }
  | { type: 'strike' }
  | { type: 'highlight'; color?: HighlightSwatch }
  | { type: 'code' }
  | { type: 'wikilink'; target?: string; url?: string; remove?: boolean }
  | { type: 'makeCard' }
  | { type: 'makeMultiClozeCard' }
  | { type: 'clearFormat' }
  | { type: 'size'; size: TextSizeTier }
  | { type: 'color'; color: 'default' | 'teal' | 'crimson' | 'amber' }
  | { type: 'insertTable'; rows: number; cols: number }
  | { type: 'insertOutline' }
  | { type: 'addChild' }
  | { type: 'toggleNote' }
  | { type: 'indent' }
  | { type: 'outdent' }
  | { type: 'toggleTodo' }
  | { type: 'insertTag'; tag?: string }
  | { type: 'duplicateNode' }
  | { type: 'deleteNode' }
  | { type: 'undo' }
  | { type: 'redo' };

interface FormattingToolbarProps {
  visible: boolean;
  onAction: (action: InlineFormatAction) => void;
  activeFormats?: ActiveFormatState;
  onClose?: () => void;
}

const SIZE_TIERS: Array<{ id: TextSizeTier; shortLabel: string; label: string }> = [
  { id: 'sm', shortLabel: '小', label: '小号字' },
  { id: 'base', shortLabel: '正文', label: '正文标准字号' },
  { id: 'md', shortLabel: '稍大', label: '稍大强调' },
  { id: 'lg', shortLabel: '副标', label: '副标题字号' },
  { id: 'xl', shortLabel: '大标', label: '大标题字号' },
];

const COLOR_DOTS: Array<{ id: 'default' | 'teal' | 'crimson' | 'amber'; label: string; color: string }> = [
  { id: 'default', label: '默认色', color: 'var(--ink-primary)' },
  { id: 'teal', label: '黛青', color: 'var(--fmt-teal)' },
  { id: 'crimson', label: '朱砂', color: 'var(--fmt-crimson)' },
  { id: 'amber', label: '琥珀', color: 'var(--fmt-amber)' },
];

const HIGHLIGHT_SWATCHES: Array<{ id: HighlightSwatch; label: string; bg: string; line: string }> = [
  { id: 'amber', label: '琥珀黄高亮', bg: 'var(--hl-swatch-amber-bg)', line: 'var(--hl-swatch-amber-line)' },
  { id: 'teal', label: '黛青绿高亮', bg: 'var(--hl-swatch-teal-bg)', line: 'var(--hl-swatch-teal-line)' },
  { id: 'crimson', label: '朱砂红高亮', bg: 'var(--hl-swatch-crimson-bg)', line: 'var(--hl-swatch-crimson-line)' },
  { id: 'slate', label: '石板灰高亮', bg: 'var(--hl-swatch-slate-bg)', line: 'var(--hl-swatch-slate-line)' },
];

/**
 * Full Mubu-parity+ two-row animated formatting & outline toolbar.
 * Uses CSS grid-row + damped spring pop transition so lock/unlock animates smoothly.
 */
export const FormattingToolbar: React.FC<FormattingToolbarProps> = ({
  visible,
  onAction,
  activeFormats = DEFAULT_ACTIVE_FORMATS,
}) => {
  const [tableMenuOpen, setTableMenuOpen] = React.useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = React.useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = React.useState(false);
  const [tableRows, setTableRows] = React.useState(3);
  const [tableCols, setTableCols] = React.useState(3);
  const [activeHl, setActiveHl] = React.useState<HighlightSwatch>('amber');

  React.useEffect(() => {
    if (!visible) {
      setTableMenuOpen(false);
      setStyleMenuOpen(false);
      setMoreMenuOpen(false);
    }
  }, [visible]);

  React.useEffect(() => {
    if (activeFormats.highlight) {
      setActiveHl(activeFormats.highlight);
    }
  }, [activeFormats.highlight]);

  const fire = (action: InlineFormatAction) => {
    markToolbarTap();
    onAction(action);
  };

  const iconBtnClass =
    'w-8 h-8 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0 hover:bg-black/5 disabled:opacity-35 disabled:cursor-not-allowed';

  const activeStyle = (isActive: boolean, fallbackColor = 'var(--ink-primary)'): React.CSSProperties =>
    isActive
      ? { background: 'var(--accent-soft)', color: 'var(--accent)' }
      : { background: 'transparent', color: fallbackColor };

  const structDisabled = !activeFormats.hasStructuralActions;
  const hasStyleActive =
    styleMenuOpen ||
    activeFormats.bold ||
    activeFormats.italic ||
    activeFormats.underline ||
    activeFormats.strike ||
    activeFormats.size !== 'base' ||
    activeFormats.color !== 'default';
  const activeSwatch = HIGHLIGHT_SWATCHES.find((s) => s.id === activeHl) ?? HIGHLIGHT_SWATCHES[0];

  return (
    <div
      className="toolbar-collapse-wrap w-full"
      data-open={visible ? 'true' : 'false'}
      aria-hidden={!visible}
      style={{ touchAction: 'manipulation' }}
      onMouseDown={(e) => {
        markToolbarTap();
        e.preventDefault();
      }}
      onTouchStart={() => {
        markToolbarTap();
      }}
    >
      <div className="toolbar-collapse-inner">
        <div
          className="w-full flex flex-col items-center gap-1 pt-1.5 pb-0.5"
          style={{
            fontFamily: 'var(--font-sans)',
            borderTop: '0.5px solid var(--hairline)',
          }}
        >
          {/* Mobile (<sm): Single crisp, zero-clipping high-frequency row */}
          <div className="flex sm:hidden items-center justify-between gap-1 w-full px-2 h-9">
            <button
              type="button"
              onClick={() => fire({ type: 'highlight', color: activeHl })}
              aria-label="背景高亮并设为重点"
              aria-pressed={activeFormats.highlight !== null}
              title="背景高亮（同步为背诵重点）"
              className="inline-flex items-center gap-1 px-2 h-7 rounded-full border-0 cursor-pointer shrink-0 font-medium whitespace-nowrap"
              style={{
                background: activeSwatch.bg,
                borderBottom: `1.5px solid ${activeSwatch.line}`,
                color: 'var(--ink-primary)',
                fontSize: '13px',
                boxShadow: activeFormats.highlight ? '0 0 0 1.5px var(--accent)' : 'none',
              }}
            >
              <HighlighterCircle size={15} />
              <span>高亮</span>
            </button>

            <button
              type="button"
              onClick={() => fire({ type: 'makeCard' })}
              aria-label="制卡"
              title="选词生成挖空闪卡 (Ctrl+Shift+K)"
              className="inline-flex items-center gap-1 px-2 h-7 rounded-full border-0 cursor-pointer shrink-0 font-medium whitespace-nowrap"
              style={{
                background: activeFormats.hasSelection ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                color: activeFormats.hasSelection ? 'var(--accent)' : 'var(--ink-primary)',
                fontSize: '13px',
              }}
            >
              <Cards size={15} />
              <span>制卡</span>
            </button>

            <button
              type="button"
              onClick={() => {
                markToolbarTap();
                setStyleMenuOpen((v) => !v);
                setMoreMenuOpen(false);
                setTableMenuOpen(false);
              }}
              aria-label="样式与字号"
              aria-expanded={styleMenuOpen}
              title="字体样式、字号与颜色"
              className="inline-flex items-center justify-center px-2 h-7 rounded-full border-0 cursor-pointer shrink-0 font-semibold whitespace-nowrap"
              style={{
                fontSize: '13px',
                background: hasStyleActive ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                color: hasStyleActive ? 'var(--accent)' : 'var(--ink-primary)',
              }}
            >
              Aa
            </button>

            <button
              type="button"
              onClick={() => fire({ type: 'insertOutline' })}
              aria-label="插入分点大纲"
              title="在光标处插入多级分点大纲"
              className={iconBtnClass}
              style={{ color: 'var(--ink-secondary)' }}
            >
              <TreeStructure size={16} />
            </button>

            <button
              type="button"
              onClick={() => {
                markToolbarTap();
                setTableMenuOpen((v) => !v);
                setStyleMenuOpen(false);
                setMoreMenuOpen(false);
              }}
              aria-label="插入表格"
              aria-expanded={tableMenuOpen}
              title="插入表格"
              className={iconBtnClass}
              style={activeStyle(tableMenuOpen, 'var(--ink-secondary)')}
            >
              <TableIcon size={16} />
            </button>

            <button
              type="button"
              disabled={structDisabled}
              onClick={() => fire({ type: 'undo' })}
              aria-label="撤销"
              title={structDisabled ? '仅大纲节点支持' : '撤销 (Ctrl+Z)'}
              className={iconBtnClass}
              style={{ color: 'var(--ink-secondary)' }}
            >
              <ArrowCounterClockwise size={16} />
            </button>

            <button
              type="button"
              onClick={() => {
                markToolbarTap();
                setMoreMenuOpen((v) => !v);
                setStyleMenuOpen(false);
                setTableMenuOpen(false);
              }}
              aria-label="更多操作"
              aria-expanded={moreMenuOpen}
              title="更多编辑操作"
              className={iconBtnClass}
              style={activeStyle(moreMenuOpen, 'var(--ink-secondary)')}
            >
              <DotsThree size={18} weight="bold" />
            </button>
          </div>

          {/* Desktop/Tablet (>=sm) Row 1: Rich text formatting & 5 discrete font-size tiers */}
          <div className="hidden sm:flex items-center gap-0.5 px-1 h-8 overflow-x-auto no-scrollbar max-w-full">
            <button type="button" onClick={() => fire({ type: 'bold' })} aria-label="加粗" aria-pressed={activeFormats.bold} title="加粗" className={iconBtnClass} style={activeStyle(activeFormats.bold)}>
              <TextB size={16} weight="bold" />
            </button>
            <button type="button" onClick={() => fire({ type: 'italic' })} aria-label="斜体" aria-pressed={activeFormats.italic} title="斜体" className={iconBtnClass} style={activeStyle(activeFormats.italic)}>
              <TextItalic size={16} />
            </button>
            <button type="button" onClick={() => fire({ type: 'underline' })} aria-label="下划线" aria-pressed={activeFormats.underline} title="下划线" className={iconBtnClass} style={activeStyle(activeFormats.underline)}>
              <TextUnderline size={16} />
            </button>
            <button type="button" onClick={() => fire({ type: 'strike' })} aria-label="删除线" aria-pressed={activeFormats.strike} title="删除线" className={iconBtnClass} style={activeStyle(activeFormats.strike)}>
              <TextStrikethrough size={16} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="字号档位">
              {SIZE_TIERS.map((tier) => {
                const isActive = activeFormats.size === tier.id;
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => fire({ type: 'size', size: tier.id })}
                    aria-label={tier.label}
                    aria-pressed={isActive}
                    title={tier.label}
                    className="px-2 h-7 rounded-full border-0 cursor-pointer shrink-0 font-medium whitespace-nowrap"
                    style={{
                      fontSize: '13px',
                      background: isActive ? 'var(--accent-soft)' : 'transparent',
                      color: isActive ? 'var(--accent)' : 'var(--ink-secondary)',
                      fontWeight: isActive ? 600 : 500,
                    }}
                  >
                    {tier.shortLabel}
                  </button>
                );
              })}
            </div>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            {COLOR_DOTS.map((c) => {
              const isActive = activeFormats.color === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => fire({ type: 'color', color: c.id })}
                  aria-label={`文字颜色 ${c.label}`}
                  aria-pressed={isActive}
                  title={`文字色：${c.label}`}
                  className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full block"
                    style={{
                      background: c.color,
                      border: '1px solid var(--hairline)',
                      boxShadow: isActive ? '0 0 0 2px var(--accent)' : 'none',
                    }}
                  />
                </button>
              );
            })}

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button
              type="button"
              onClick={() => fire({ type: 'highlight', color: activeHl })}
              aria-label="背景高亮并设为重点"
              aria-pressed={activeFormats.highlight !== null}
              title="背景高亮（同步为背诵重点）"
              className="inline-flex items-center gap-1 px-2 h-7 rounded-full border-0 cursor-pointer shrink-0 font-medium whitespace-nowrap"
              style={{
                background: activeSwatch.bg,
                borderBottom: `1.5px solid ${activeSwatch.line}`,
                color: 'var(--ink-primary)',
                fontSize: '13px',
                boxShadow: activeFormats.highlight ? '0 0 0 1.5px var(--accent)' : 'none',
              }}
            >
              <HighlighterCircle size={15} />
              <span>高亮</span>
            </button>
            <div className="flex items-center gap-0.5 ml-0.5 shrink-0">
              {HIGHLIGHT_SWATCHES.map((s) => {
                const selected = activeHl === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setActiveHl(s.id);
                      fire({ type: 'highlight', color: s.id });
                    }}
                    aria-label={s.label}
                    aria-pressed={activeFormats.highlight === s.id}
                    title={s.label}
                    className="w-6 h-6 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
                  >
                    <span
                      className="w-4 h-4 rounded-sm block"
                      style={{
                        background: s.bg,
                        borderBottom: `2px solid ${s.line}`,
                        boxShadow: selected ? '0 0 0 1.5px var(--ink-primary)' : '0 0 0 0.5px var(--hairline)',
                      }}
                    />
                  </button>
                );
              })}
            </div>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button
              type="button"
              onClick={() => fire({ type: 'makeCard' })}
              aria-label="制卡"
              title="选词生成挖空闪卡 (Ctrl+Shift+K)"
              className="inline-flex items-center gap-1 px-2.5 h-7 rounded-full border-0 cursor-pointer shrink-0 font-medium whitespace-nowrap"
              style={{
                background: activeFormats.hasSelection ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                color: activeFormats.hasSelection ? 'var(--accent)' : 'var(--ink-primary)',
                fontSize: '13px',
              }}
            >
              <Cards size={15} />
              <span>制卡</span>
            </button>

            <button type="button" onClick={() => fire({ type: 'clearFormat' })} aria-label="清除格式" title="清除选中文本或当前节点格式" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <Eraser size={16} />
            </button>
          </div>

          {/* Desktop/Tablet (>=sm) Row 2: Outline node & block actions */}
          <div className="hidden sm:flex items-center gap-0.5 px-1 h-8 overflow-x-auto no-scrollbar max-w-full">
            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'addChild' })} aria-label="添加子节点" title={structDisabled ? '仅大纲节点支持' : '添加子节点 (Ctrl+Enter)'} className={iconBtnClass} style={{ color: 'var(--accent)' }}>
              <Plus size={16} weight="bold" />
            </button>
            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'indent' })} aria-label="缩进" title={structDisabled ? '仅大纲节点支持' : '缩进为子节点 (Tab)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowElbowDownRight size={16} />
            </button>
            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'outdent' })} aria-label="提升" title={structDisabled ? '仅大纲节点支持' : '提升层级 (Shift+Tab)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowBendUpLeft size={16} />
            </button>
            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'toggleNote' })} aria-label="备注" title={structDisabled ? '仅大纲节点支持' : '添加或编辑备注'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <NotePencil size={16} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'toggleTodo' })} aria-label="待办" title={structDisabled ? '仅大纲节点支持' : '切换待办复选框'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <CheckSquare size={16} />
            </button>
            <button
              type="button"
              onClick={() => {
                markToolbarTap();
                setTableMenuOpen((v) => !v);
                setStyleMenuOpen(false);
                setMoreMenuOpen(false);
              }}
              aria-label="插入表格"
              title="插入表格"
              className={iconBtnClass}
              style={{ color: tableMenuOpen ? 'var(--accent)' : 'var(--ink-secondary)' }}
            >
              <TableIcon size={16} />
            </button>
            <button
              type="button"
              onClick={() => fire({ type: 'insertOutline' })}
              aria-label="插入分点大纲"
              title="在光标处插入多级分点大纲"
              className={iconBtnClass}
              style={{ color: 'var(--ink-secondary)' }}
            >
              <TreeStructure size={16} />
            </button>
            <button type="button" onClick={() => fire({ type: 'code' })} aria-label="行内代码" aria-pressed={activeFormats.code} title="行内代码或公式" className={iconBtnClass} style={activeStyle(activeFormats.code, 'var(--ink-secondary)')}>
              <Code size={16} />
            </button>
            <button type="button" data-tag-toolbar-trigger="true" onClick={() => fire({ type: 'insertTag' })} aria-label="插入标签" title="插入 #标签" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <Hash size={16} />
            </button>
            <button
              type="button"
              data-link-toolbar-trigger="true"
              onClick={() => fire({ type: 'wikilink' })}
              aria-label="插入链接"
              aria-pressed={activeFormats.wikilink}
              title="添加站内笔记或网页链接"
              className={iconBtnClass}
              style={activeStyle(activeFormats.wikilink, 'var(--fmt-link)')}
            >
              <LinkSimple size={16} />
            </button>
            <button
              type="button"
              onClick={() => fire({ type: 'makeMultiClozeCard' })}
              aria-label="本段多空合并制卡"
              title="将本段所有高亮合并为 1 张多空闪卡"
              className={iconBtnClass}
              style={{ color: 'var(--accent)' }}
            >
              <StackSimple size={15} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'duplicateNode' })} aria-label="复制节点" title={structDisabled ? '仅大纲节点支持' : '复制节点 (Ctrl+D)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <Copy size={15} />
            </button>
            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'deleteNode' })} aria-label="删除节点" title={structDisabled ? '仅大纲节点支持' : '删除当前节点'} className={iconBtnClass} style={{ color: 'var(--danger)' }}>
              <Trash size={15} />
            </button>

            <span className="w-px h-3.5 mx-1 shrink-0" style={{ background: 'var(--hairline)' }} />

            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'undo' })} aria-label="撤销" title={structDisabled ? '仅大纲节点支持' : '撤销 (Ctrl+Z)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowCounterClockwise size={15} />
            </button>
            <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'redo' })} aria-label="重做" title={structDisabled ? '仅大纲节点支持' : '重做 (Ctrl+Shift+Z)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
              <ArrowClockwise size={15} />
            </button>
          </div>

          {/* Mobile (<sm): Expandable Aa Style Panel */}
          {styleMenuOpen && (
            <div
              role="group"
              aria-label="字体样式面板"
              className="sm:hidden w-full py-1.5 px-2 space-y-1.5 animate-pop-in"
              style={{ borderTop: '0.5px solid var(--hairline)' }}
            >
              <div className="flex items-center justify-center gap-1">
                {SIZE_TIERS.map((tier) => {
                  const isActive = activeFormats.size === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => fire({ type: 'size', size: tier.id })}
                      aria-label={tier.label}
                      aria-pressed={isActive}
                      className="px-2.5 h-7 rounded-full border-0 cursor-pointer shrink-0 font-medium whitespace-nowrap"
                      style={{
                        fontSize: '13px',
                        background: isActive ? 'var(--accent-soft)' : 'transparent',
                        color: isActive ? 'var(--accent)' : 'var(--ink-secondary)',
                        fontWeight: isActive ? 600 : 500,
                      }}
                    >
                      {tier.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-0.5">
                <button type="button" onClick={() => fire({ type: 'bold' })} aria-label="加粗" aria-pressed={activeFormats.bold} title="加粗" className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0" style={activeStyle(activeFormats.bold)}>
                  <TextB size={15} weight="bold" />
                </button>
                <button type="button" onClick={() => fire({ type: 'italic' })} aria-label="斜体" aria-pressed={activeFormats.italic} title="斜体" className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0" style={activeStyle(activeFormats.italic)}>
                  <TextItalic size={15} />
                </button>
                <button type="button" onClick={() => fire({ type: 'underline' })} aria-label="下划线" aria-pressed={activeFormats.underline} title="下划线" className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0" style={activeStyle(activeFormats.underline)}>
                  <TextUnderline size={15} />
                </button>
                <button type="button" onClick={() => fire({ type: 'strike' })} aria-label="删除线" aria-pressed={activeFormats.strike} title="删除线" className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0" style={activeStyle(activeFormats.strike)}>
                  <TextStrikethrough size={15} />
                </button>

                <span className="w-px h-3.5 mx-0.5 shrink-0" style={{ background: 'var(--hairline)' }} />

                {COLOR_DOTS.map((c) => {
                  const isActive = activeFormats.color === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => fire({ type: 'color', color: c.id })}
                      aria-label={`文字颜色 ${c.label}`}
                      aria-pressed={isActive}
                      title={`文字色：${c.label}`}
                      className="w-[22px] h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full block"
                        style={{
                          background: c.color,
                          border: '1px solid var(--hairline)',
                          boxShadow: isActive ? '0 0 0 2px var(--accent)' : 'none',
                        }}
                      />
                    </button>
                  );
                })}

                <span className="w-px h-3.5 mx-0.5 shrink-0" style={{ background: 'var(--hairline)' }} />

                {HIGHLIGHT_SWATCHES.map((s) => {
                  const selected = activeHl === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setActiveHl(s.id);
                        fire({ type: 'highlight', color: s.id });
                      }}
                      aria-label={s.label}
                      aria-pressed={activeFormats.highlight === s.id}
                      title={s.label}
                      className="w-[22px] h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-sm block"
                        style={{
                          background: s.bg,
                          borderBottom: `2px solid ${s.line}`,
                          boxShadow: selected ? '0 0 0 1.5px var(--ink-primary)' : '0 0 0 0.5px var(--hairline)',
                        }}
                      />
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => fire({ type: 'clearFormat' })}
                  aria-label="清除格式"
                  title="清除选中文本或当前节点格式"
                  className="w-7 h-7 rounded-full border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <Eraser size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Mobile (<sm): Expandable 更多 Panel */}
          {moreMenuOpen && (
            <div
              role="group"
              aria-label="更多编辑操作面板"
              className="sm:hidden flex flex-wrap items-center justify-center gap-1 w-full py-1.5 px-2 animate-pop-in"
              style={{ borderTop: '0.5px solid var(--hairline)' }}
            >
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'addChild' })} aria-label="添加子节点" title={structDisabled ? '仅大纲节点支持' : '添加子节点 (Ctrl+Enter)'} className={iconBtnClass} style={{ color: 'var(--accent)' }}>
                <Plus size={16} weight="bold" />
              </button>
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'indent' })} aria-label="缩进" title={structDisabled ? '仅大纲节点支持' : '缩进为子节点 (Tab)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
                <ArrowElbowDownRight size={16} />
              </button>
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'outdent' })} aria-label="提升" title={structDisabled ? '仅大纲节点支持' : '提升层级 (Shift+Tab)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
                <ArrowBendUpLeft size={16} />
              </button>
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'toggleNote' })} aria-label="备注" title={structDisabled ? '仅大纲节点支持' : '添加或编辑备注'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
                <NotePencil size={16} />
              </button>
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'toggleTodo' })} aria-label="待办" title={structDisabled ? '仅大纲节点支持' : '切换待办复选框'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
                <CheckSquare size={16} />
              </button>
              <button type="button" onClick={() => fire({ type: 'code' })} aria-label="行内代码" aria-pressed={activeFormats.code} title="行内代码或公式" className={iconBtnClass} style={activeStyle(activeFormats.code, 'var(--ink-secondary)')}>
                <Code size={16} />
              </button>
              <button type="button" data-tag-toolbar-trigger="true" onClick={() => fire({ type: 'insertTag' })} aria-label="插入标签" title="插入 #标签" className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
                <Hash size={16} />
              </button>
              <button
                type="button"
                data-link-toolbar-trigger="true"
                onClick={() => fire({ type: 'wikilink' })}
                aria-label="插入链接"
                aria-pressed={activeFormats.wikilink}
                title="添加站内笔记或网页链接"
                className={iconBtnClass}
                style={activeStyle(activeFormats.wikilink, 'var(--fmt-link)')}
              >
                <LinkSimple size={16} />
              </button>
              <button
                type="button"
                onClick={() => fire({ type: 'makeMultiClozeCard' })}
                aria-label="本段多空合并制卡"
                title="将本段所有高亮合并为 1 张多空闪卡"
                className={iconBtnClass}
                style={{ color: 'var(--accent)' }}
              >
                <StackSimple size={15} />
              </button>
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'duplicateNode' })} aria-label="复制节点" title={structDisabled ? '仅大纲节点支持' : '复制节点 (Ctrl+D)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
                <Copy size={15} />
              </button>
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'deleteNode' })} aria-label="删除节点" title={structDisabled ? '仅大纲节点支持' : '删除当前节点'} className={iconBtnClass} style={{ color: 'var(--danger)' }}>
                <Trash size={15} />
              </button>
              <button type="button" disabled={structDisabled} onClick={() => fire({ type: 'redo' })} aria-label="重做" title={structDisabled ? '仅大纲节点支持' : '重做 (Ctrl+Shift+Z)'} className={iconBtnClass} style={{ color: 'var(--ink-secondary)' }}>
                <ArrowClockwise size={15} />
              </button>
            </div>
          )}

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
                onClick={() => {
                  markToolbarTap();
                  setTableRows((r) => Math.min(10, r + 1));
                }}
                className="inline-flex items-center gap-0.5 h-7 px-2 rounded-full border-0 cursor-pointer"
                style={{ background: 'var(--bg-surface)', color: 'var(--ink-primary)', fontSize: '13px' }}
              >
                <Plus size={12} />
                <span>行</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  markToolbarTap();
                  setTableCols((c) => Math.min(8, c + 1));
                }}
                className="inline-flex items-center gap-0.5 h-7 px-2 rounded-full border-0 cursor-pointer"
                style={{ background: 'var(--bg-surface)', color: 'var(--ink-primary)', fontSize: '13px' }}
              >
                <Plus size={12} />
                <span>列</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  fire({ type: 'insertTable', rows: tableRows, cols: tableCols });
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
