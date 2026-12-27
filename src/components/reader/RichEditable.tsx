import React, { useEffect, useRef } from 'react';
import type { InlineFormatAction } from './FormattingToolbar';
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
  // Optional outline structural actions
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
      el.className = 'font-semibold';
      return { el, selector: 'strong, b' };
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
      const el = document.createElement('mark');
      el.className = 'fmt-hl';
      return { el, selector: 'mark, .fmt-hl' };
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
 * - Zero visible Markdown markers (`==`, `**`, `<u>`, `<span ...>`) while editing
 * - IME-safe composition guards & 450ms debounced commits
 * - Persistent saved Selection range so touch-tablet toolbar taps never lose selection
 * - Instant serialization back to existing Markdown/span syntax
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
    }
  };

  const restoreSelection = (): boolean => {
    const el = elRef.current;
    const range = savedRangeRef.current;
    if (!el || !range) return false;
    try {
      el.focus({ preventScroll: true });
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

  // Hydrate initial & external value changes without clobbering active typing
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const isFocused = document.activeElement === el;
    if (value !== lastSerializedRef.current || el.innerHTML === '') {
      if (!isFocused || !composingRef.current) {
        if (!isFocused || el.innerHTML === '') {
          el.innerHTML = inlineTokensToHtml(value);
          lastSerializedRef.current = value;
        }
      }
    }
  }, [value, id]);

  // Register handle & listen to selectionchange so tablet selections are always remembered
  useEffect(() => {
    const el = elRef.current;
    if (!el || !editable) return;

    const handle: RichEditorHandle = {
      id,
      element: el,
      getText: () => (elRef.current ? htmlToInlineMarkdown(elRef.current) : lastSerializedRef.current),
      getCleanText: () => elRef.current?.textContent ?? '',
      saveSelection,
      restoreSelection,
      applyFormat: (action) => {
        const root = elRef.current;
        if (!root) return null;

        // Restore range saved before toolbar touch/blur
        restoreSelection();
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return null;
        const range = sel.getRangeAt(0);
        if (!root.contains(range.commonAncestorContainer)) return null;

        if (action.type === 'clearFormat') {
          if (range.collapsed) {
            const plain = root.textContent ?? '';
            root.textContent = plain;
          } else {
            const frag = range.extractContents();
            const textNode = document.createTextNode(frag.textContent ?? '');
            range.insertNode(textNode);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(textNode);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
          root.normalize();
          saveSelection();
          const md = commitNow();
          return { nextMarkdown: md };
        }

        if (action.type === 'insertTag') {
          const text = '#标签';
          const tagSpan = document.createElement('span');
          tagSpan.className = 'fmt-tag';
          tagSpan.textContent = text;
          range.deleteContents();
          range.insertNode(tagSpan);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(tagSpan);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          saveSelection();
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

        // Remove color when clicking default dot
        if (action.type === 'color' && action.color === 'default') {
          const colorAncestor = findMatchingAncestor(range.commonAncestorContainer, root, '[class*="fmt-color-"]');
          if (colorAncestor) {
            unwrapElement(colorAncestor);
            root.normalize();
            saveSelection();
            const md = commitNow();
            return { nextMarkdown: md };
          }
          return null;
        }

        const spec = createWrapperForAction(action);
        if (!spec) return null;

        // Toggle off if selection is already inside the exact same formatting tag
        const existingAncestor = findMatchingAncestor(range.commonAncestorContainer, root, spec.selector);
        if (existingAncestor && (range.collapsed || existingAncestor.textContent === range.toString())) {
          unwrapElement(existingAncestor);
          root.normalize();
          saveSelection();
          const md = commitNow();
          return { nextMarkdown: md };
        }

        // Compute clean-text offset BEFORE mutating DOM
        let selectedCleanText: string | undefined;
        let startOffset: number | undefined;
        let endOffset: number | undefined;
        if (!range.collapsed) {
          selectedCleanText = range.toString();
          startOffset = getCleanOffset(root, range.startContainer, range.startOffset);
          endOffset = startOffset + selectedCleanText.length;
        }

        const wrapper = spec.el;
        if (range.collapsed) {
          wrapper.textContent = '重点文字';
          range.insertNode(wrapper);
        } else {
          const contents = range.extractContents();
          wrapper.appendChild(contents);
          if (action.type === 'wikilink') {
            wrapper.setAttribute('data-wiki', wrapper.textContent?.trim() ?? '');
          }
          range.insertNode(wrapper);
        }

        const nextRange = document.createRange();
        nextRange.selectNodeContents(wrapper);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();

        root.normalize();
        const md = commitNow();
        return {
          nextMarkdown: md,
          selectedCleanText,
          start: startOffset,
          end: endOffset,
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
    };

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

  const buildQuickHandle = (): RichEditorHandle | null => {
    const el = elRef.current;
    if (!el) return null;
    // Reuse focus registration via synthetic call
    return {
      id,
      element: el,
      getText: () => htmlToInlineMarkdown(el),
      getCleanText: () => el.textContent ?? '',
      saveSelection,
      restoreSelection,
      applyFormat: (action) => {
        restoreSelection();
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return null;
        const range = sel.getRangeAt(0);
        if (!el.contains(range.commonAncestorContainer)) return null;

        if (action.type === 'clearFormat') {
          if (range.collapsed) {
            el.textContent = el.textContent ?? '';
          } else {
            const frag = range.extractContents();
            const textNode = document.createTextNode(frag.textContent ?? '');
            range.insertNode(textNode);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(textNode);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
          el.normalize();
          saveSelection();
          return { nextMarkdown: commitNow() };
        }

        if (action.type === 'insertTag') {
          const tagSpan = document.createElement('span');
          tagSpan.className = 'fmt-tag';
          tagSpan.textContent = '#标签';
          range.deleteContents();
          range.insertNode(tagSpan);
          const nextRange = document.createRange();
          nextRange.selectNodeContents(tagSpan);
          sel.removeAllRanges();
          sel.addRange(nextRange);
          saveSelection();
          return { nextMarkdown: commitNow() };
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

        if (action.type === 'color' && action.color === 'default') {
          const colorAncestor = findMatchingAncestor(range.commonAncestorContainer, el, '[class*="fmt-color-"]');
          if (colorAncestor) {
            unwrapElement(colorAncestor);
            el.normalize();
            saveSelection();
            return { nextMarkdown: commitNow() };
          }
          return null;
        }

        const spec = createWrapperForAction(action);
        if (!spec) return null;

        const existingAncestor = findMatchingAncestor(range.commonAncestorContainer, el, spec.selector);
        if (existingAncestor && (range.collapsed || existingAncestor.textContent === range.toString())) {
          unwrapElement(existingAncestor);
          el.normalize();
          saveSelection();
          return { nextMarkdown: commitNow() };
        }

        let selectedCleanText: string | undefined;
        let startOffset: number | undefined;
        let endOffset: number | undefined;
        if (!range.collapsed) {
          selectedCleanText = range.toString();
          startOffset = getCleanOffset(el, range.startContainer, range.startOffset);
          endOffset = startOffset + selectedCleanText.length;
        }

        const wrapper = spec.el;
        if (range.collapsed) {
          wrapper.textContent = '重点文字';
          range.insertNode(wrapper);
        } else {
          const contents = range.extractContents();
          wrapper.appendChild(contents);
          if (action.type === 'wikilink') {
            wrapper.setAttribute('data-wiki', wrapper.textContent?.trim() ?? '');
          }
          range.insertNode(wrapper);
        }

        const nextRange = document.createRange();
        nextRange.selectNodeContents(wrapper);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();

        el.normalize();
        return {
          nextMarkdown: commitNow(),
          selectedCleanText,
          start: startOffset,
          end: endOffset,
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
    };
  };

  return (
    <div
      ref={elRef}
      contentEditable={editable}
      suppressContentEditableWarning
      data-placeholder={placeholder}
      role={editable ? 'textbox' : undefined}
      aria-multiline={editable ? 'true' : undefined}
      onFocus={() => {
        if (!editable) return;
        const h = buildQuickHandle();
        if (h) onRegisterEditor?.(h);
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
        onMouseUp?.();
      }}
      onTouchEnd={() => saveSelection()}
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
            onBlurValue(md);
          }, 140);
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
