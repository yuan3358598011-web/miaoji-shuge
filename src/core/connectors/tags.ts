import type { OutlineNode, RichBlock } from '../domain/types';

/**
 * Matches inline `#tag` tokens identically to `RichTextInline.tsx`.
 */
const INLINE_HASHTAG_RE = /#([\u4e00-\u9fffA-Za-z0-9_-]{1,20})/g;

/**
 * CSS hex color literals (3, 6, or 8 hex digits) such as `#fff`, `#1e5e55`, `#ff00aa`
 * should not be treated as study tags.
 */
const HEX_COLOR_RE = /^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function normalizeSingleTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').trim();
}

function isIgnorableTag(tag: string): boolean {
  return !tag || tag === '标签';
}

/**
 * Parse user-entered tag input (comma, Chinese enumeration comma, or whitespace separated).
 * Strips leading `#`, trims whitespace, removes empty items and the placeholder `'标签'`,
 * and deduplicates while preserving order.
 */
export function parseTagInput(raw: string): string[] {
  if (!raw) return [];
  const parts = raw.split(/[,，、\s]+/);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const part of parts) {
    const cleaned = normalizeSingleTag(part);
    if (isIgnorableTag(cleaned)) continue;
    if (!seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }

  return result;
}

/**
 * Extract unique inline `#hashtags` from a chapter's blocks and structuredNoteMd.
 * - Matches `#([\u4e00-\u9fffA-Za-z0-9_-]{1,20})` (same as RichTextInline).
 * - Ignores Markdown headings (`# 标题` has a space, and `##标题` has a preceding `#`).
 * - Ignores URL fragments inside `[label](https://...)` or bare `https://...` links.
 * - Ignores the literal placeholder `#标签` and hex color codes (`#fff`, `#1e5e55`, `#ff00aa`).
 */
export function extractInlineHashtagsFromChapter(chapter: {
  blocks: RichBlock[];
  structuredNoteMd?: string;
}): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  const scanText = (text: string | undefined) => {
    if (!text) return;
    // Neutralize URL fragments inside markdown links or bare URLs so `#anchor` is not treated as a tag
    const sanitized = text.replace(/https?:\/\/[^\s)\]]+/g, ' ');
    INLINE_HASHTAG_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = INLINE_HASHTAG_RE.exec(sanitized)) !== null) {
      // Ignore consecutive hashes like `##标题`
      if (match.index > 0 && sanitized[match.index - 1] === '#') {
        continue;
      }
      const tag = match[1];
      if (isIgnorableTag(tag) || HEX_COLOR_RE.test(tag)) {
        continue;
      }
      if (!seen.has(tag)) {
        seen.add(tag);
        result.push(tag);
      }
    }
  };

  const walkOutline = (nodes: OutlineNode[]) => {
    for (const node of nodes) {
      scanText(node.text);
      if (node.note) scanText(node.note);
      if (node.children.length > 0) {
        walkOutline(node.children);
      }
    }
  };

  for (const block of chapter.blocks) {
    if (block.type === 'paragraph' || block.type === 'heading') {
      scanText(block.text);
    } else if (block.type === 'list') {
      for (const item of block.items) {
        scanText(item);
      }
    } else if (block.type === 'outline') {
      walkOutline(block.items);
    }
  }

  if (chapter.structuredNoteMd) {
    scanText(chapter.structuredNoteMd);
  }

  return result;
}

/**
 * Merge incoming tags into existing book tags without duplicates, preserving existing order.
 */
export function mergeBookTags(existing: string[], incoming: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  for (const list of [existing, incoming]) {
    for (const raw of list) {
      const cleaned = normalizeSingleTag(raw);
      if (isIgnorableTag(cleaned)) continue;
      if (!seen.has(cleaned)) {
        seen.add(cleaned);
        result.push(cleaned);
      }
    }
  }

  return result;
}
