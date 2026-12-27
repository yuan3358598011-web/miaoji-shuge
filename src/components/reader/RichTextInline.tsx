import React from 'react';
import type { InlineFormatAction } from './FormattingToolbar';

export function getFormatWrapper(
  action: Exclude<InlineFormatAction, { type: 'insertTable' }>
): { prefix: string; suffix: string } {
  switch (action.type) {
    case 'bold':
      return { prefix: '**', suffix: '**' };
    case 'underline':
      return { prefix: '<u>', suffix: '</u>' };
    case 'strike':
      return { prefix: '~~', suffix: '~~' };
    case 'highlight':
      return { prefix: '==', suffix: '==' };
    case 'size':
      return { prefix: `<span class="fmt-${action.size}">`, suffix: '</span>' };
    case 'color':
      if (action.color === 'default') return { prefix: '', suffix: '' };
      return { prefix: `<span class="fmt-color-${action.color}">`, suffix: '</span>' };
  }
}

/**
 * Pure helper to wrap selected text inside a Markdown/HTML inline format tag.
 */
export function wrapSelectionWithFormat(
  fullText: string,
  start: number,
  end: number,
  wrapper: { prefix: string; suffix: string }
): { nextText: string; nextStart: number; nextEnd: number } {
  const safeStart = Math.max(0, Math.min(start, fullText.length));
  const safeEnd = Math.max(safeStart, Math.min(end, fullText.length));
  const before = fullText.slice(0, safeStart);
  const selected = fullText.slice(safeStart, safeEnd);
  const after = fullText.slice(safeEnd);

  if (selected.length === 0) {
    const placeholder = '重点文字';
    const nextText = `${before}${wrapper.prefix}${placeholder}${wrapper.suffix}${after}`;
    return {
      nextText,
      nextStart: safeStart + wrapper.prefix.length,
      nextEnd: safeStart + wrapper.prefix.length + placeholder.length,
    };
  }

  // Toggle off if already wrapped identically
  if (
    before.endsWith(wrapper.prefix) &&
    after.startsWith(wrapper.suffix)
  ) {
    const nextText =
      before.slice(0, before.length - wrapper.prefix.length) +
      selected +
      after.slice(wrapper.suffix.length);
    return {
      nextText,
      nextStart: safeStart - wrapper.prefix.length,
      nextEnd: safeEnd - wrapper.prefix.length,
    };
  }

  const nextText = `${before}${wrapper.prefix}${selected}${wrapper.suffix}${after}`;
  return {
    nextText,
    nextStart: safeStart + wrapper.prefix.length,
    nextEnd: safeEnd + wrapper.prefix.length,
  };
}

/**
 * Render inline rich Markdown tokens (`**bold**`, `~~strike~~`, `<u>u</u>`,
 * `<span class="fmt-...">...</span>`, `[[wikilink]]`) as true inline React nodes
 * without breaking line flow or stranding trailing punctuation.
 */
export function renderRichInlineTokens(text: string, keyPrefix = 'ri'): React.ReactNode {
  if (!text) return null;
  const normalized = text.replace(
    /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
    (_m, target: string, alias?: string) => alias ?? target
  );

  const tokenRe =
    /(\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|<u>([\s\S]*?)<\/u>|<span class="(fmt-[a-z0-9-\s]+)">([\s\S]*?)<\/span>)/g;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let idx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(normalized)) !== null) {
    if (match.index > cursor) {
      nodes.push(normalized.slice(cursor, match.index));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[2] !== undefined) {
      nodes.push(<strong key={key} className="font-semibold">{match[2]}</strong>);
    } else if (match[3] !== undefined) {
      nodes.push(<span key={key} className="fmt-s">{match[3]}</span>);
    } else if (match[4] !== undefined) {
      nodes.push(<span key={key} className="fmt-u">{match[4]}</span>);
    } else if (match[5] !== undefined && match[6] !== undefined) {
      nodes.push(<span key={key} className={match[5]}>{match[6]}</span>);
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < normalized.length) {
    nodes.push(normalized.slice(cursor));
  }
  return nodes.length === 1 ? nodes[0] : nodes;
}
