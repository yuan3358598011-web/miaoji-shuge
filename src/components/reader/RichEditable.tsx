import React, { useEffect, useRef } from 'react';
import { isToolbarTapRecent, type InlineFormatAction } from './FormattingToolbar';
import { htmlToInlineMarkdown, inlineTokensToHtml } from './RichTextInline';

export interface FormatApplyResult {
  nextMarkdown: string;
  selectedCleanText?: string;
  start?: number;
  end?: number;
}

export interface RichEditorHandle {
  id: string;
  element: HTMLElement;
  getText: () => string;
  getCleanText: () => string;
  saveSelection: () => void;
  restoreSelection: () => boolean;
  applyFormat: (action: InlineFormatAction) => FormatApplyResult | null;
  addChild?: () => void;
  indent?: () => void;
  outdent?: () => void;
  toggleNote?: () => void;
  toggleTodo?: () => void;
  duplicateNode?: () => void;
  deleteNode?: () => void;
  undo?: () => void;
  redo?: () => void;
}

interface RichEditableProps {
  id: string;
  value: string;
  editable?: boolean;
  autoFocus?: boolean;
  focusAtEnd?: boolean;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  onCommit: (markdown: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLDivElement>, currentMarkdown: string) => void;
  onRegisterEditor?: (handle: RichEditorHandle | null) => void;
  onBlurValue?: (finalMarkdown: string) => void;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  onMouseUp?: () => void;
  structuralActions?: Pick<
    RichEditorHandle,
    'addChild' | 'indent' | 'outdent' | 'toggleNote' | 'toggleTodo' | 'duplicateNode' | 'deleteNode' | 'undo' | 'redo'
  >;
}

function getCleanOffset(root: HTMLElement, targetNode: Node, targetOffset: number): number {
  const pre = document.createRange();
  pre.selectNodeContents(root);
  pre.setEnd(targetNode, targetOffset);
  return pre.toString().length;
}

/**
 * Restore a DOM Selection Range covering exact clean-text character offsets [start, end]
 * inside `root` after DOM unwrap/normalize operations.
 */
function restoreCleanCharRange(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let startNode: Node | null = null;
  let startOff = 0;
  let endNode: Node | null = null;
  let endOff = 0;

  let cur: Node | null;
  while ((cur = walker.nextNode())) {
    const len = cur.textContent?.length ?? 0;
    if (!startNode && pos + len >= start) {
      startNode = cur;
      startOff = Math.max(0, start - pos);
    }
    if (!endNode && pos + len >= end) {
      endNode = cur;
      endOff = Math.max(0, end - pos);
      break;
    }
    pos += len;
  }

  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOff);
  range.setEnd(endNode, endOff);
  const sel = window.getSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
  return range;
}

function findMatchingAncestor(node: Node, root: HTMLElement, selector: string): HTMLElement | null {
  let cur: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
  while (cur && cur !== root) {
    if (cur.nodeType === Node.ELEMENT_NODE && (cur as HTMLElement).matches(selector)) {
      return cur as HTMLElement;
    }
    cur = cur.parentNode;
  }
  return null;
}

function unwrapElement(el: HTMLElement): void {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
}

function createWrapperForAction(
  action: Extract<
    InlineFormatAction,
    { type: 'bold' | 'italic' | 'underline' | 'strike' | 'highlight' | 'code' | 'wikilink' | 'size' | 'color' }
  >
): { el: HTMLElement; selector: string } | null {
  switch (action.type) {
    case 'bold': {
      const el = document.createElement('strong');
      el.className = 'fmt-b font-bold';
      return { el, selector: 'strong, b, .fmt-b' };
    }
    case 'italic': {
      const el = document.createElement('em');
      el.className = 'fmt-i';
      return { el, selector: 'em, i, .fmt-i' };
    }
    case 'underline': {
      const el = document.createElement('span');
      el.className = 'fmt-u';
      return { el, selector: 'u, .fmt-u' };
    }
    case 'strike': {
      const el = document.createElement('span');
      el.className = 'fmt-s';
      return { el, selector: 's, del, strike, .fmt-s' };
    }
    case 'highlight': {
      const color = action.color ?? 'amber';
      if (color === 'amber') {
        const el = document.createElement('mark');
        el.className = 'fmt-hl';
        return { el, selector: 'mark, .fmt-hl, .fmt-hl-amber' };
      }
      const el = document.createElement('span');
      el.className = `fmt-hl-${color}`;
      return { el, selector: `.fmt-hl-${color}` };
    }
    case 'code': {
      const el = document.createElement('code');
      el.className = 'fmt-code';
      return { el, selector: 'code, .fmt-code' };
    }
    case 'wikilink': {
      const el = document.createElement('span');
      el.className = 'fmt-wikilink';
      return { el, selector: '.fmt-wikilink' };
    }
    case 'size': {
      const el = document.createElement('span');
      el.className = `fmt-${action.size}`;
      return { el, selector: `.fmt-${action.size}` };
    }
    case 'color': {
      if (action.color === 'default') return null;
      const el = document.createElement('span');
      el.className = `fmt-color-${action.color}`;
      return { el, selector: `.fmt-color-${action.color}` };
    }
  }
}

/**
 * True WYSIWYG inline rich text editor (contentEditable) with:
 * - Zero visible Markdown markers while editing
 * - Exact selection preservation across both wrap AND unwrap (never inserts junk placeholder text)
 * - 4-color highlight parity with AI/import/rule
 * - IME-safe composition guards & 450ms debounced commits
 * - Tablet-proof focus stability during toolbar taps
 */
export const RichEditable: React.FC<RichEditableProps> = ({
  id,
  value,
  editable = true,
  autoFocus = false,
  focusAtEnd = true,
  placeholder = '输入内容…',
  className = '',
  style,
  onCommit,
  onKeyDown,
  onRegisterEditor,
  onBlurValue,
  onClick,
  onMouseUp,
  structuralActions,
}) => {
  const elRef = useRef<HTMLDivElement | null>(null);
  const composingRef = useRef(false);
  const flushTimerRef = useRef<number | null>(null);
  const savedOffsetsRef = useRef<{ start: number; end: number } | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const lastSerializedRef = useRef<string>(value);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const actionsRef = useRef(structuralActions);
  actionsRef.current = structuralActions;

  const saveSelection = () => {
    const el = elRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
      const s = getCleanOffset(el, range.startContainer, range.startOffset);
      const e = getCleanOffset(el, range.endContainer, range.endOffset);
      if (e >= s) {
        savedOffsetsRef.current = { start: s, end: e };
      }
    }
  };

  const restoreSelection = (): boolean => {
    const el = elRef.current;
    if (!el || !el.isConnected) return false;
    try {
      el.focus({ preventScroll: true });
      // Prefer exact clean-text offsets so unwrap/normalize never drops selection
      if (savedOffsetsRef.current && savedOffsetsRef.current.end > savedOffsetsRef.current.start) {
        const restored = restoreCleanCharRange(el, savedOffsetsRef.current.start, savedOffsetsRef.current.end);
        if (restored) {
          savedRangeRef.current = restored.cloneRange();
          return true;
        }
      }
      const range = savedRangeRef.current;
      if (!range) return false;
      const sel = window.getSelection();
      if (!sel) return false;
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    } catch {
      return false;
    }
  };

  const commitNow = (): string => {
    if (flushTimerRef.current) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    const el = elRef.current;
    if (!el) return lastSerializedRef.current;
    const md = htmlToInlineMarkdown(el);
    lastSerializedRef.current = md;
    onCommitRef.current(md);
    return md;
  };

  const scheduleFlush = () => {
    if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
    flushTimerRef.current = window.setTimeout(() => {
      if (!composingRef.current && elRef.current) {
        const md = htmlToInlineMarkdown(elRef.current);
        lastSerializedRef.current = md;
        onCommitRef.current(md);
      }
    }, 450);
  };

  const createHandle = (el: HTMLElement): RichEditorHandle => ({
    id,
    element: el,
    getText: () => (elRef.current ? htmlToInlineMarkdown(elRef.current) : lastSerializedRef.current),
    getCleanText: () => elRef.current?.textContent ?? '',
    saveSelection,
    restoreSelection,
    applyFormat: (action) => {
      const root = elRef.current;
      if (!root || !root.isConnected) return null;

      restoreSelection();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) return null;

      const cleanStart = getCleanOffset(root, range.startContainer, range.startOffset);
      const cleanEnd = getCleanOffset(root, range.endContainer, range.endOffset);
      const hasSelection = cleanEnd > cleanStart;

      if (action.type === 'clearFormat') {
        if (!hasSelection) {
          root.textContent = root.textContent ?? '';
        } else {
          const frag = range.extractContents();
          const textNode = document.createTextNode(frag.textContent ?? '');
          range.insertNode(textNode);
          root.normalize();
          const restored = restoreCleanCharRange(root, cleanStart, cleanEnd);
          if (restored) {
            savedRangeRef.current = restored.cloneRange();
            savedOffsetsRef.current = { start: cleanStart, end: cleanEnd };
          }
        }
        const md = commitNow();
        return { nextMarkdown: md };
      }

      if (action.type === 'insertTag') {
        const tagText = '#标签';
        const tagSpan = document.createElement('span');
        tagSpan.className = 'fmt-tag';
        tagSpan.textContent = tagText;
        range.deleteContents();
        range.insertNode(tagSpan);
        root.normalize();
        const restored = restoreCleanCharRange(root, cleanStart, cleanStart + tagText.length);
        if (restored) {
          savedRangeRef.current = restored.cloneRange();
          savedOffsetsRef.current = { start: cleanStart, end: cleanStart + tagText.length };
        }
        const md = commitNow();
        return { nextMarkdown: md };
      }

      if (
        action.type !== 'bold' &&
        action.type !== 'italic' &&
        action.type !== 'underline' &&
        action.type !== 'strike' &&
        action.type !== 'highlight' &&
        action.type !== 'code' &&
        action.type !== 'wikilink' &&
        action.type !== 'size' &&
        action.type !== 'color'
      ) {
        return null;
      }

      // Remove color when clicking default dot while preserving selection
      if (action.type === 'color' && action.color === 'default') {
        const colorAncestor = findMatchingAncestor(range.commonAncestorContainer, root, '[class*="fmt-color-"]');
        if (colorAncestor) {
          unwrapElement(colorAncestor);
          root.normalize();
          if (hasSelection) {
            const restored = restoreCleanCharRange(root, cleanStart, cleanEnd);
            if (restored) {
              savedRangeRef.current = restored.cloneRange();
              savedOffsetsRef.current = { start: cleanStart, end: cleanEnd };
            }
          }
          const md = commitNow();
          return { nextMarkdown: md };
        }
        return null;
      }

      // NEVER insert junk placeholder text like "重点文字" when nothing is selected!
      if (!hasSelection) {
        return null;
      }

      const spec = createWrapperForAction(action);
      if (!spec) return null;

      // Toggle OFF if already wrapped in matching tag, AND restore exact [cleanStart, cleanEnd] selection!
      const existingAncestor = findMatchingAncestor(range.commonAncestorContainer, root, spec.selector);
      if (existingAncestor) {
        unwrapElement(existingAncestor);
        root.normalize();
        const restored = restoreCleanCharRange(root, cleanStart, cleanEnd);
        if (restored) {
          savedRangeRef.current = restored.cloneRange();
          savedOffsetsRef.current = { start: cleanStart, end: cleanEnd };
        }
        const md = commitNow();
        return { nextMarkdown: md };
      }

      // If switching highlight color, unwrap any other highlight color first so marks stay clean
      if (action.type === 'highlight') {
        const otherHl = findMatchingAncestor(
          range.commonAncestorContainer,
          root,
          'mark, .fmt-hl, .fmt-hl-amber, .fmt-hl-teal, .fmt-hl-crimson, .fmt-hl-slate'
        );
        if (otherHl) {
          unwrapElement(otherHl);
          root.normalize();
          const refreshed = restoreCleanCharRange(root, cleanStart, cleanEnd);
          if (refreshed) {
            range.setStart(refreshed.startContainer, refreshed.startOffset);
            range.setEnd(refreshed.endContainer, refreshed.endOffset);
          }
        }
      }

      const selectedCleanText = range.toString();
      const contents = range.extractContents();
      const wrapper = spec.el;
      wrapper.appendChild(contents);
      if (action.type === 'wikilink') {
        wrapper.setAttribute('data-wiki', wrapper.textContent?.trim() ?? '');
      }
      range.insertNode(wrapper);
      root.normalize();

      // Keep the EXACT same characters selected so user can chain bold + highlight + underline!
      const restored = restoreCleanCharRange(root, cleanStart, cleanEnd);
      if (restored) {
        savedRangeRef.current = restored.cloneRange();
        savedOffsetsRef.current = { start: cleanStart, end: cleanEnd };
      }

      const md = commitNow();
      return {
        nextMarkdown: md,
        selectedCleanText,
        start: cleanStart,
        end: cleanEnd,
      };
    },
    addChild: () => actionsRef.current?.addChild?.(),
    indent: () => actionsRef.current?.indent?.(),
    outdent: () => actionsRef.current?.outdent?.(),
    toggleNote: () => actionsRef.current?.toggleNote?.(),
    toggleTodo: () => actionsRef.current?.toggleTodo?.(),
    duplicateNode: () => actionsRef.current?.duplicateNode?.(),
    deleteNode: () => actionsRef.current?.deleteNode?.(),
    undo: () => actionsRef.current?.undo?.(),
    redo: () => actionsRef.current?.redo?.(),
  });

  // Hydrate initial & external value changes without clobbering active typing
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const isFocused = document.activeElement === el;
    if (value !== lastSerializedRef.current || el.innerHTML === '') {
      if (!isFocused || el.innerHTML === '') {
        el.innerHTML = inlineTokensToHtml(value);
        lastSerializedRef.current = value;
      }
    }
  }, [value, id]);

  // Register handle & listen to selectionchange so tablet selections are always remembered
  useEffect(() => {
    const el = elRef.current;
    if (!el || !editable) return;

    const handle = createHandle(el);
    const onSelChange = () => {
      if (document.activeElement === el) saveSelection();
    };
    document.addEventListener('selectionchange', onSelChange);

    if (autoFocus) {
      el.focus({ preventScroll: true });
      if (focusAtEnd) {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        savedRangeRef.current = range.cloneRange();
      }
      onRegisterEditor?.(handle);
    }

    return () => {
      document.removeEventListener('selectionchange', onSelChange);
      if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, editable, autoFocus]);

  return (
    <div
      ref={elRef}
      contentEditable={editable}
      suppressContentEditableWarning
      data-placeholder={placeholder}
      role={editable ? 'textbox' : undefined}
      aria-multiline={editable ? 'true' : undefined}
      onFocus={() => {
        if (!editable || !elRef.current) return;
        onRegisterEditor?.(createHandle(elRef.current));
      }}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={() => {
        composingRef.current = false;
        saveSelection();
        scheduleFlush();
      }}
      onInput={() => {
        if (!composingRef.current) {
          saveSelection();
          scheduleFlush();
        }
      }}
      onKeyUp={() => saveSelection()}
      onMouseUp={() => {
        saveSelection();
        if (elRef.current && editable) onRegisterEditor?.(createHandle(elRef.current));
        onMouseUp?.();
      }}
      onTouchEnd={() => {
        saveSelection();
        if (elRef.current && editable) onRegisterEditor?.(createHandle(elRef.current));
      }}
      onClick={onClick}
      onPaste={(e) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain');
        document.execCommand('insertText', false, text);
        scheduleFlush();
      }}
      onKeyDown={(e) => {
        if (composingRef.current || e.nativeEvent.isComposing) return;
        if (onKeyDown && elRef.current) {
          const md = htmlToInlineMarkdown(elRef.current);
          onKeyDown(e, md);
        }
      }}
      onBlur={() => {
        saveSelection();
        if (flushTimerRef.current) {
          window.clearTimeout(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        const md = elRef.current ? htmlToInlineMarkdown(elRef.current) : lastSerializedRef.current;
        if (md !== lastSerializedRef.current) {
          lastSerializedRef.current = md;
          onCommitRef.current(md);
        }
        if (onBlurValue) {
          window.setTimeout(() => {
            // Do NOT unmount the editor when blur was caused by tapping the formatting toolbar!
            if (isToolbarTapRecent(550)) return;
            onBlurValue(md);
          }, 180);
        }
      }}
      className={`rich-editable w-full bg-transparent border-0 outline-none p-0 ${className}`}
      style={{
        fontSize: 'inherit',
        fontFamily: 'inherit',
        color: 'var(--ink-primary)',
        lineHeight: 1.78,
        ...style,
      }}
    />
  );
};
