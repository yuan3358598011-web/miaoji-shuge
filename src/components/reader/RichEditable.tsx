import React, { useEffect, useRef } from 'react';
import {
  DEFAULT_ACTIVE_FORMATS,
  isToolbarOverlayOpen,
  isToolbarTapRecent,
  type ActiveFormatState,
  type HighlightSwatch,
  type InlineFormatAction,
  type TextSizeTier,
} from './FormattingToolbar';
import { htmlToInlineMarkdown, inlineTokensToHtml } from './RichTextInline';

export interface FormatApplyResult {
  nextMarkdown: string;
  selectedCleanText?: string;
  start?: number;
  end?: number;
  noSelection?: boolean;
}

export interface CaretSplitResult {
  beforeMarkdown: string;
  afterMarkdown: string;
  isAtStart: boolean;
  isAtEnd: boolean;
}

export interface RichEditorHandle {
  id: string;
  element: HTMLElement;
  getText: () => string;
  getCleanText: () => string;
  hasSelection: () => boolean;
  getSelectedText: () => string;
  getSelectionOffsets: () => { start: number; end: number } | null;
  getSelectionRect: () => DOMRect | null;
  saveSelection: () => void;
  restoreSelection: () => boolean;
  getActiveFormats: () => ActiveFormatState;
  applyFormat: (action: InlineFormatAction) => FormatApplyResult | null;
  splitAtCaret: () => CaretSplitResult | null;
  setContent: (markdown: string) => void;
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
  focusRequest?: { seq: number; offset?: number | 'end' } | null;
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

const SIZE_SELECTOR = '.fmt-sm, .fmt-md, .fmt-lg, .fmt-xl';
const COLOR_SELECTOR = '[class*="fmt-color-"]';
const HIGHLIGHT_SELECTOR = 'mark, .fmt-hl, .fmt-hl-amber, .fmt-hl-teal, .fmt-hl-crimson, .fmt-hl-slate';
const LINK_SELECTOR = '.fmt-wikilink, .fmt-extlink, a[href]';

/**
 * Compute character offset using the exact same TreeWalker(SHOW_TEXT) traversal as restoreCleanCharRange
 * so offset calculation and selection restoration never diverge across nested spans or empty nodes.
 */
function getCleanOffset(root: HTMLElement, targetNode: Node, targetOffset: number): number {
  const pre = document.createRange();
  pre.setStart(root, 0);
  try {
    pre.setEnd(targetNode, targetOffset);
  } catch {
    return root.textContent?.length ?? 0;
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0;
  let cur: Node | null;
  while ((cur = walker.nextNode())) {
    if (cur === targetNode) {
      total += Math.min(targetOffset, cur.textContent?.length ?? 0);
      return total;
    }
    if (pre.intersectsNode(cur)) {
      const nodeRange = document.createRange();
      nodeRange.selectNodeContents(cur);
      if (nodeRange.compareBoundaryPoints(Range.END_TO_END, pre) <= 0) {
        total += cur.textContent?.length ?? 0;
      } else {
        // Target is an element boundary inside or before this text node
        return total;
      }
    }
  }
  return total;
}

/**
 * Restore a DOM Selection Range covering exact clean-text character offsets [start, end]
 * inside `root` after DOM wrap/unwrap/normalize operations.
 */
function restoreCleanCharRange(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let pos = 0;
  let startNode: Node | null = null;
  let startOff = 0;
  let endNode: Node | null = null;
  let endOff = 0;
  let lastTextNode: Node | null = null;

  let cur: Node | null;
  while ((cur = walker.nextNode())) {
    const len = cur.textContent?.length ?? 0;
    lastTextNode = cur;
    if (!startNode && pos + len >= start) {
      startNode = cur;
      startOff = Math.max(0, Math.min(len, start - pos));
    }
    if (!endNode && pos + len >= end) {
      endNode = cur;
      endOff = Math.max(0, Math.min(len, end - pos));
      break;
    }
    pos += len;
  }

  if (!startNode && !endNode && start === 0 && end === 0) {
    const range = document.createRange();
    range.setStart(root, 0);
    range.collapse(true);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
    }
    return range;
  }
  if (!startNode && lastTextNode) {
    startNode = lastTextNode;
    startOff = lastTextNode.textContent?.length ?? 0;
  }
  if (!endNode && lastTextNode) {
    endNode = lastTextNode;
    endOff = lastTextNode.textContent?.length ?? 0;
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

function stripMatchingDescendants(container: DocumentFragment | HTMLElement, selector: string): boolean {
  const matches = Array.from(container.querySelectorAll(selector)) as HTMLElement[];
  for (let i = matches.length - 1; i >= 0; i--) {
    unwrapElement(matches[i]);
  }
  return matches.length > 0;
}

const EMPTY_FORMAT_SELECTOR = 'span, mark, strong, b, em, i, u, s, del, strike, code, a';

/**
 * Iteratively remove empty inline format wrappers (e.g. `<span class="fmt-xl"></span>`,
 * `<mark class="fmt-hl"><strong></strong></mark>`) left behind by range extraction or tier switches.
 * Preserves elements containing `<br>` line breaks.
 */
export function pruneEmptyFormatTags(root: HTMLElement): void {
  let removed = true;
  while (removed) {
    removed = false;
    const candidates = Array.from(root.querySelectorAll(EMPTY_FORMAT_SELECTOR)) as HTMLElement[];
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if ((el.textContent ?? '') === '' && !el.querySelector('br')) {
        el.parentNode?.removeChild(el);
        removed = true;
      }
    }
  }
}

function getIntersectingElements(root: HTMLElement, range: Range, selector: string): HTMLElement[] {
  const all = Array.from(root.querySelectorAll(selector)) as HTMLElement[];
  return all.filter((el) => {
    try {
      return range.intersectsNode(el);
    } catch {
      return false;
    }
  });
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
      if (action.url) {
        const el = document.createElement('a');
        el.className = 'fmt-extlink';
        el.setAttribute('href', action.url);
        el.setAttribute('data-href', action.url);
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
        return { el, selector: LINK_SELECTOR };
      }
      const el = document.createElement('span');
      el.className = 'fmt-wikilink';
      return { el, selector: LINK_SELECTOR };
    }
    case 'size': {
      if (action.size === 'base') return null;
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

function inspectActiveFormats(
  root: HTMLElement,
  range: Range | null,
  hasStructuralActions: boolean
): ActiveFormatState {
  if (!range || !root.contains(range.commonAncestorContainer)) {
    return { ...DEFAULT_ACTIVE_FORMATS, hasStructuralActions };
  }
  const anchor = range.startContainer;
  const hasSelection = !range.collapsed;

  const has = (sel: string) =>
    Boolean(findMatchingAncestor(anchor, root, sel)) ||
    (hasSelection && getIntersectingElements(root, range, sel).length > 0);

  let size: TextSizeTier = 'base';
  if (has('.fmt-xl')) size = 'xl';
  else if (has('.fmt-lg')) size = 'lg';
  else if (has('.fmt-md')) size = 'md';
  else if (has('.fmt-sm')) size = 'sm';

  let color: ActiveFormatState['color'] = 'default';
  if (has('.fmt-color-teal')) color = 'teal';
  else if (has('.fmt-color-crimson')) color = 'crimson';
  else if (has('.fmt-color-amber')) color = 'amber';

  let highlight: HighlightSwatch | null = null;
  if (has('.fmt-hl-teal')) highlight = 'teal';
  else if (has('.fmt-hl-crimson')) highlight = 'crimson';
  else if (has('.fmt-hl-slate')) highlight = 'slate';
  else if (has('mark, .fmt-hl, .fmt-hl-amber')) highlight = 'amber';

  return {
    bold: has('strong, b, .fmt-b'),
    italic: has('em, i, .fmt-i'),
    underline: has('u, .fmt-u'),
    strike: has('s, del, strike, .fmt-s'),
    code: has('code, .fmt-code'),
    wikilink: has(LINK_SELECTOR),
    size,
    color,
    highlight,
    hasSelection,
    hasStructuralActions,
  };
}

/**
 * True WYSIWYG inline rich text editor (contentEditable) with:
 * - Zero visible Markdown markers while editing
 * - Exact selection preservation across wrap, unwrap, cross-span, and parent re-renders
 * - 5 discrete non-compounding size tiers & 4-color highlight parity
 * - IME-safe composition guards & 450ms debounced commits
 * - Tablet-proof focus stability during toolbar taps
 */
export const RichEditable: React.FC<RichEditableProps> = ({
  id,
  value,
  editable = true,
  autoFocus = false,
  focusAtEnd = true,
  focusRequest,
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
      if (document.activeElement !== el) {
        el.focus({ preventScroll: true });
      }
      // Prefer exact clean-text offsets so unwrap/normalize/re-render never drops selection
      if (savedOffsetsRef.current && savedOffsetsRef.current.end >= savedOffsetsRef.current.start) {
        const restored = restoreCleanCharRange(el, savedOffsetsRef.current.start, savedOffsetsRef.current.end);
        if (restored) {
          savedRangeRef.current = restored.cloneRange();
          return true;
        }
      }
      const range = savedRangeRef.current;
      if (!range || !el.contains(range.commonAncestorContainer)) return false;
      const sel = window.getSelection();
      if (!sel) return false;
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    } catch {
      return false;
    }
  };

  const keepSelectionAlive = (start: number, end: number) => {
    const root = elRef.current;
    if (!root) return;
    savedOffsetsRef.current = { start, end };
    const restored = restoreCleanCharRange(root, start, end);
    if (restored) {
      savedRangeRef.current = restored.cloneRange();
    }
    // Reinforce after React finishes flushing any parent state update from commitNow()
    requestAnimationFrame(() => {
      const live = elRef.current;
      if (!live || !live.isConnected) return;
      if (document.activeElement !== live) {
        live.focus({ preventScroll: true });
      }
      const again = restoreCleanCharRange(live, start, end);
      if (again) {
        savedRangeRef.current = again.cloneRange();
      }
    });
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

  const hasStructural = () => Boolean(actionsRef.current?.addChild);

  const createHandle = (el: HTMLElement): RichEditorHandle => ({
    id,
    element: el,
    getText: () => (elRef.current ? htmlToInlineMarkdown(elRef.current) : lastSerializedRef.current),
    getCleanText: () => elRef.current?.textContent ?? '',
    hasSelection: () => {
      const root = elRef.current;
      if (!root || !root.isConnected) return false;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (root.contains(r.commonAncestorContainer) && !r.collapsed) return true;
      }
      if (savedOffsetsRef.current && savedOffsetsRef.current.end > savedOffsetsRef.current.start) {
        return true;
      }
      if (
        savedRangeRef.current &&
        root.contains(savedRangeRef.current.commonAncestorContainer) &&
        !savedRangeRef.current.collapsed
      ) {
        return true;
      }
      return false;
    },
    getSelectedText: () => {
      const root = elRef.current;
      if (!root || !root.isConnected) return '';
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (root.contains(r.commonAncestorContainer) && !r.collapsed) {
          return r.toString();
        }
      }
      if (savedOffsetsRef.current && savedOffsetsRef.current.end > savedOffsetsRef.current.start) {
        return (root.textContent ?? '').slice(savedOffsetsRef.current.start, savedOffsetsRef.current.end);
      }
      if (savedRangeRef.current && root.contains(savedRangeRef.current.commonAncestorContainer)) {
        return savedRangeRef.current.toString();
      }
      return '';
    },
    getSelectionOffsets: () => {
      const root = elRef.current;
      if (!root || !root.isConnected) return null;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (root.contains(r.commonAncestorContainer)) {
          const start = getCleanOffset(root, r.startContainer, r.startOffset);
          const end = getCleanOffset(root, r.endContainer, r.endOffset);
          return { start, end: Math.max(start, end) };
        }
      }
      if (savedOffsetsRef.current) {
        return { ...savedOffsetsRef.current };
      }
      return null;
    },
    getSelectionRect: () => {
      const root = elRef.current;
      if (!root || !root.isConnected) return null;
      const sel = window.getSelection();
      let range: Range | null = null;
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (root.contains(r.commonAncestorContainer)) range = r;
      }
      if (!range && savedRangeRef.current && root.contains(savedRangeRef.current.commonAncestorContainer)) {
        range = savedRangeRef.current;
      }
      if (range) {
        const rect = range.getBoundingClientRect();
        if (rect && (rect.width > 0 || rect.height > 0)) return rect;
        const firstClientRect = range.getClientRects()[0];
        if (firstClientRect && (firstClientRect.width > 0 || firstClientRect.height > 0)) {
          return firstClientRect;
        }
      }
      return root.getBoundingClientRect();
    },
    saveSelection,
    restoreSelection,
    getActiveFormats: () => {
      const root = elRef.current;
      if (!root || !root.isConnected) {
        return { ...DEFAULT_ACTIVE_FORMATS, hasStructuralActions: hasStructural() };
      }
      const sel = window.getSelection();
      let liveRange: Range | null = null;
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (root.contains(r.commonAncestorContainer)) liveRange = r;
      }
      return inspectActiveFormats(root, liveRange ?? savedRangeRef.current, hasStructural());
    },
    applyFormat: (action) => {
      const root = elRef.current;
      if (!root || !root.isConnected) return null;

      restoreSelection();
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return { nextMarkdown: lastSerializedRef.current, noSelection: true };
      const range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) {
        return { nextMarkdown: lastSerializedRef.current, noSelection: true };
      }

      const cleanStart = getCleanOffset(root, range.startContainer, range.startOffset);
      const cleanEnd = getCleanOffset(root, range.endContainer, range.endOffset);
      const hasSelection = cleanEnd > cleanStart;

      if (action.type === 'clearFormat') {
        if (!hasSelection) {
          root.textContent = root.textContent ?? '';
          pruneEmptyFormatTags(root);
          root.normalize();
        } else {
          const frag = range.extractContents();
          const textNode = document.createTextNode(frag.textContent ?? '');
          range.insertNode(textNode);
          pruneEmptyFormatTags(root);
          root.normalize();
          keepSelectionAlive(cleanStart, cleanEnd);
        }
        const md = commitNow();
        return { nextMarkdown: md };
      }

      if (action.type === 'insertTag') {
        if (action.tag !== undefined) {
          const cleanTag = action.tag.replace(/^#+/, '').trim();
          if (!cleanTag) {
            return { nextMarkdown: lastSerializedRef.current };
          }
          const tagText = `#${cleanTag}`;
          const tagSpan = document.createElement('span');
          tagSpan.className = 'fmt-tag';
          tagSpan.textContent = tagText;
          const spaceNode = document.createTextNode(' ');
          const insertRange = range.cloneRange();
          insertRange.collapse(false);
          insertRange.insertNode(spaceNode);
          insertRange.insertNode(tagSpan);
          pruneEmptyFormatTags(root);
          root.normalize();
          const afterOffset = cleanEnd + tagText.length + 1;
          keepSelectionAlive(afterOffset, afterOffset);
          const md = commitNow();
          return { nextMarkdown: md };
        }

        if (!hasSelection) {
          return { nextMarkdown: lastSerializedRef.current, noSelection: true };
        }

        const selectedClean = range.toString();
        const tagAncestor = findMatchingAncestor(range.commonAncestorContainer, root, '.fmt-tag');
        if (tagAncestor) {
          const rawTag = tagAncestor.textContent ?? '';
          const unwrapped = rawTag.replace(/^#/, '');
          const tagStart = getCleanOffset(root, tagAncestor, 0);
          const removedChars = rawTag.length - unwrapped.length;
          tagAncestor.parentNode?.replaceChild(document.createTextNode(unwrapped), tagAncestor);
          pruneEmptyFormatTags(root);
          root.normalize();
          const nextStart = Math.max(tagStart, cleanStart - (cleanStart > tagStart ? removedChars : 0));
          const nextEnd = Math.max(nextStart, cleanEnd - removedChars);
          keepSelectionAlive(nextStart, nextEnd);
          const md = commitNow();
          return { nextMarkdown: md };
        }

        const intersectingTags = getIntersectingElements(root, range, '.fmt-tag');
        if (intersectingTags.length > 0) {
          let totalRemoved = 0;
          for (const tagEl of intersectingTags) {
            const rawTag = tagEl.textContent ?? '';
            const unwrapped = rawTag.replace(/^#/, '');
            totalRemoved += rawTag.length - unwrapped.length;
            tagEl.parentNode?.replaceChild(document.createTextNode(unwrapped), tagEl);
          }
          pruneEmptyFormatTags(root);
          root.normalize();
          keepSelectionAlive(cleanStart, Math.max(cleanStart, cleanEnd - totalRemoved));
          const md = commitNow();
          return { nextMarkdown: md };
        }

        if (selectedClean.trimStart().startsWith('#')) {
          const unwrapped = selectedClean.replace(/^(\s*)#/, '$1');
          range.deleteContents();
          range.insertNode(document.createTextNode(unwrapped));
          pruneEmptyFormatTags(root);
          root.normalize();
          keepSelectionAlive(cleanStart, cleanStart + unwrapped.length);
          const md = commitNow();
          return { nextMarkdown: md };
        }

        const cleanedWord = selectedClean.replace(/^#+/, '').trim();
        if (!cleanedWord) {
          return { nextMarkdown: lastSerializedRef.current };
        }
        const lead = selectedClean.match(/^\s*/)?.[0] ?? '';
        const trail = selectedClean.match(/\s*$/)?.[0] ?? '';
        const tagText = `#${cleanedWord}`;
        const tagSpan = document.createElement('span');
        tagSpan.className = 'fmt-tag';
        tagSpan.textContent = tagText;

        range.deleteContents();
        if (trail) range.insertNode(document.createTextNode(trail));
        range.insertNode(tagSpan);
        if (lead) range.insertNode(document.createTextNode(lead));
        pruneEmptyFormatTags(root);
        root.normalize();
        const selStart = cleanStart + lead.length;
        keepSelectionAlive(selStart, selStart + tagText.length);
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

      // Remove existing link cleanly even when cursor is collapsed inside a link
      if (action.type === 'wikilink' && action.remove) {
        let existingLink = findMatchingAncestor(range.commonAncestorContainer, root, LINK_SELECTOR);
        while (existingLink) {
          unwrapElement(existingLink);
          existingLink = findMatchingAncestor(range.commonAncestorContainer, root, LINK_SELECTOR);
        }
        if (hasSelection) {
          const refreshed = restoreCleanCharRange(root, cleanStart, cleanEnd);
          if (refreshed) {
            const frag = refreshed.extractContents();
            stripMatchingDescendants(frag, LINK_SELECTOR);
            refreshed.insertNode(frag);
          }
        }
        pruneEmptyFormatTags(root);
        root.normalize();
        keepSelectionAlive(cleanStart, cleanEnd);
        const md = commitNow();
        return { nextMarkdown: md };
      }

      // Never insert junk placeholder text when nothing is selected; signal caller to show a calm toast
      if (!hasSelection) {
        return { nextMarkdown: lastSerializedRef.current, noSelection: true };
      }

      // Reset to default text color (works both inside a single span AND across multiple spans)
      if (action.type === 'color' && action.color === 'default') {
        const ancestor = findMatchingAncestor(range.commonAncestorContainer, root, COLOR_SELECTOR);
        if (ancestor) {
          unwrapElement(ancestor);
        } else {
          const frag = range.extractContents();
          stripMatchingDescendants(frag, COLOR_SELECTOR);
          range.insertNode(frag);
        }
        pruneEmptyFormatTags(root);
        root.normalize();
        keepSelectionAlive(cleanStart, cleanEnd);
        const md = commitNow();
        return { nextMarkdown: md };
      }

      // Reset to standard 'base' size tier (removes any sm/md/lg/xl ancestor or inner spans)
      if (action.type === 'size' && action.size === 'base') {
        let ancestor = findMatchingAncestor(range.commonAncestorContainer, root, SIZE_SELECTOR);
        while (ancestor) {
          unwrapElement(ancestor);
          ancestor = findMatchingAncestor(range.commonAncestorContainer, root, SIZE_SELECTOR);
        }
        const refreshed = restoreCleanCharRange(root, cleanStart, cleanEnd);
        if (refreshed) {
          const frag = refreshed.extractContents();
          stripMatchingDescendants(frag, SIZE_SELECTOR);
          refreshed.insertNode(frag);
        }
        pruneEmptyFormatTags(root);
        root.normalize();
        keepSelectionAlive(cleanStart, cleanEnd);
        const md = commitNow();
        return { nextMarkdown: md };
      }

      const spec = createWrapperForAction(action);
      if (!spec) return null;

      // For discrete 5-tier size: ALWAYS strip any existing size wrapper first so sizes never compound
      if (action.type === 'size') {
        const sameAncestor = findMatchingAncestor(range.commonAncestorContainer, root, spec.selector);
        let anySizeAncestor = findMatchingAncestor(range.commonAncestorContainer, root, SIZE_SELECTOR);
        while (anySizeAncestor) {
          unwrapElement(anySizeAncestor);
          anySizeAncestor = findMatchingAncestor(range.commonAncestorContainer, root, SIZE_SELECTOR);
        }
        pruneEmptyFormatTags(root);
        root.normalize();
        const refreshed = restoreCleanCharRange(root, cleanStart, cleanEnd);
        if (!refreshed) return null;

        // If user clicked the already-active size tier, toggle back to 'base' cleanly
        if (sameAncestor) {
          keepSelectionAlive(cleanStart, cleanEnd);
          const md = commitNow();
          return { nextMarkdown: md };
        }

        const contents = refreshed.extractContents();
        stripMatchingDescendants(contents, SIZE_SELECTOR);
        const wrapper = spec.el;
        wrapper.appendChild(contents);
        refreshed.insertNode(wrapper);
        pruneEmptyFormatTags(root);
        root.normalize();
        keepSelectionAlive(cleanStart, cleanEnd);
        const md = commitNow();
        return { nextMarkdown: md };
      }

      // For color switching: strip any existing color wrapper first
      if (action.type === 'color') {
        const sameAncestor = findMatchingAncestor(range.commonAncestorContainer, root, spec.selector);
        let anyColorAncestor = findMatchingAncestor(range.commonAncestorContainer, root, COLOR_SELECTOR);
        while (anyColorAncestor) {
          unwrapElement(anyColorAncestor);
          anyColorAncestor = findMatchingAncestor(range.commonAncestorContainer, root, COLOR_SELECTOR);
        }
        pruneEmptyFormatTags(root);
        root.normalize();
        const refreshed = restoreCleanCharRange(root, cleanStart, cleanEnd);
        if (!refreshed) return null;

        if (sameAncestor) {
          keepSelectionAlive(cleanStart, cleanEnd);
          const md = commitNow();
          return { nextMarkdown: md };
        }

        const contents = refreshed.extractContents();
        stripMatchingDescendants(contents, COLOR_SELECTOR);
        const wrapper = spec.el;
        wrapper.appendChild(contents);
        refreshed.insertNode(wrapper);
        pruneEmptyFormatTags(root);
        root.normalize();
        keepSelectionAlive(cleanStart, cleanEnd);
        const md = commitNow();
        return { nextMarkdown: md };
      }

      // When explicit target or url is provided for wikilink, replace any existing link cleanly instead of toggling off
      if (action.type === 'wikilink' && (action.url || action.target)) {
        let existingLink = findMatchingAncestor(range.commonAncestorContainer, root, LINK_SELECTOR);
        while (existingLink) {
          unwrapElement(existingLink);
          existingLink = findMatchingAncestor(range.commonAncestorContainer, root, LINK_SELECTOR);
        }
        pruneEmptyFormatTags(root);
        root.normalize();
        const refreshed = restoreCleanCharRange(root, cleanStart, cleanEnd);
        if (!refreshed) return null;

        const selectedCleanText = refreshed.toString();
        const contents = refreshed.extractContents();
        stripMatchingDescendants(contents, LINK_SELECTOR);
        const wrapper = spec.el;
        wrapper.appendChild(contents);
        if (!action.url) {
          const targetVal = (action.target ?? wrapper.textContent ?? '').trim();
          wrapper.setAttribute('data-wiki', targetVal);
        }
        refreshed.insertNode(wrapper);
        pruneEmptyFormatTags(root);
        root.normalize();
        keepSelectionAlive(cleanStart, cleanEnd);
        const md = commitNow();
        return {
          nextMarkdown: md,
          selectedCleanText,
          start: cleanStart,
          end: cleanEnd,
        };
      }

      // Toggle OFF if already wrapped in matching ancestor OR fully covered by matching spans
      const existingAncestor = findMatchingAncestor(range.commonAncestorContainer, root, spec.selector);
      if (existingAncestor) {
        unwrapElement(existingAncestor);
        pruneEmptyFormatTags(root);
        root.normalize();
        keepSelectionAlive(cleanStart, cleanEnd);
        const md = commitNow();
        return { nextMarkdown: md };
      }

      // Cross-span toggle: if the selection contains matching inner spans covering all selected text, unwrap them
      const intersecting = getIntersectingElements(root, range, spec.selector);
      if (intersecting.length > 0) {
        const selectedClean = range.toString();
        const coveredLen = intersecting.reduce((acc, node) => acc + (node.textContent?.length ?? 0), 0);
        if (coveredLen >= selectedClean.trim().length && selectedClean.trim().length > 0) {
          const frag = range.extractContents();
          stripMatchingDescendants(frag, spec.selector);
          range.insertNode(frag);
          pruneEmptyFormatTags(root);
          root.normalize();
          keepSelectionAlive(cleanStart, cleanEnd);
          const md = commitNow();
          return { nextMarkdown: md };
        }
      }

      // If switching highlight color, unwrap any other highlight color first so marks stay clean
      if (action.type === 'highlight') {
        const otherHl = findMatchingAncestor(range.commonAncestorContainer, root, HIGHLIGHT_SELECTOR);
        if (otherHl) {
          unwrapElement(otherHl);
          pruneEmptyFormatTags(root);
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
      // Prevent accidental duplicate nesting of the same format tag
      stripMatchingDescendants(contents, action.type === 'highlight' ? HIGHLIGHT_SELECTOR : spec.selector);
      const wrapper = spec.el;
      wrapper.appendChild(contents);
      if (action.type === 'wikilink') {
        wrapper.setAttribute('data-wiki', wrapper.textContent?.trim() ?? '');
      }
      range.insertNode(wrapper);
      pruneEmptyFormatTags(root);
      root.normalize();

      keepSelectionAlive(cleanStart, cleanEnd);

      const md = commitNow();
      return {
        nextMarkdown: md,
        selectedCleanText,
        start: cleanStart,
        end: cleanEnd,
      };
    },
    splitAtCaret: () => {
      const root = elRef.current;
      if (!root || !root.isConnected) return null;
      let range: Range | null = null;
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        if (root.contains(r.commonAncestorContainer)) {
          range = r.cloneRange();
        }
      }
      if (!range && savedRangeRef.current && root.contains(savedRangeRef.current.commonAncestorContainer)) {
        range = savedRangeRef.current.cloneRange();
      }
      if (!range && savedOffsetsRef.current) {
        range = restoreCleanCharRange(root, savedOffsetsRef.current.start, savedOffsetsRef.current.end);
      }
      if (!range) return null;

      const cleanStart = getCleanOffset(root, range.startContainer, range.startOffset);
      const cleanEnd = getCleanOffset(root, range.endContainer, range.endOffset);
      const totalLen = root.textContent?.length ?? 0;

      const beforeRange = document.createRange();
      beforeRange.setStart(root, 0);
      beforeRange.setEnd(range.startContainer, range.startOffset);
      const beforeDiv = document.createElement('div');
      beforeDiv.appendChild(beforeRange.cloneContents());
      pruneEmptyFormatTags(beforeDiv);
      const hasBrBefore = Boolean(beforeDiv.querySelector('br'));
      const beforeMarkdown = htmlToInlineMarkdown(beforeDiv);

      const afterRange = document.createRange();
      afterRange.setStart(range.endContainer, range.endOffset);
      afterRange.setEnd(root, root.childNodes.length);
      const afterDiv = document.createElement('div');
      afterDiv.appendChild(afterRange.cloneContents());
      pruneEmptyFormatTags(afterDiv);
      const hasBrAfter = Boolean(afterDiv.querySelector('br'));
      const afterMarkdown = htmlToInlineMarkdown(afterDiv);

      return {
        beforeMarkdown,
        afterMarkdown,
        isAtStart: range.collapsed && cleanStart === 0 && !hasBrBefore,
        isAtEnd: range.collapsed && cleanEnd === totalLen && !hasBrAfter,
      };
    },
    setContent: (markdown: string) => {
      const el = elRef.current;
      if (!el) return;
      if (flushTimerRef.current) {
        window.clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      el.innerHTML = inlineTokensToHtml(markdown);
      lastSerializedRef.current = markdown;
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

  // Register handle & listen to selectionchange so tablet/desktop selections are always remembered
  useEffect(() => {
    const el = elRef.current;
    if (!el || !editable) return;

    const handle = createHandle(el);
    const onSelChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        saveSelection();
      }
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
        const len = el.textContent?.length ?? 0;
        savedOffsetsRef.current = { start: len, end: len };
      } else {
        const restored = restoreCleanCharRange(el, 0, 0);
        if (restored) {
          savedRangeRef.current = restored.cloneRange();
        }
        savedOffsetsRef.current = { start: 0, end: 0 };
      }
      onRegisterEditor?.(handle);
    }

    return () => {
      document.removeEventListener('selectionchange', onSelChange);
      if (flushTimerRef.current) window.clearTimeout(flushTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, editable, autoFocus]);

  useEffect(() => {
    if (!focusRequest || !editable || !elRef.current) return;
    const el = elRef.current;
    const rafId = requestAnimationFrame(() => {
      if (!el.isConnected) return;
      el.focus({ preventScroll: true });
      if (focusRequest.offset === 'end') {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        savedRangeRef.current = range.cloneRange();
        const len = el.textContent?.length ?? 0;
        savedOffsetsRef.current = { start: len, end: len };
      } else if (typeof focusRequest.offset === 'number') {
        const restored = restoreCleanCharRange(el, focusRequest.offset, focusRequest.offset);
        if (restored) {
          savedRangeRef.current = restored.cloneRange();
        }
        savedOffsetsRef.current = { start: focusRequest.offset, end: focusRequest.offset };
      }
      onRegisterEditor?.(createHandle(el));
    });
    return () => cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.seq]);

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
            // Do NOT unmount the editor when blur was caused by tapping the formatting toolbar or an open toolbar popover!
            if (isToolbarTapRecent(550) || isToolbarOverlayOpen()) return;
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
