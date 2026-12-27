import React from 'react';
import type { InlineFormatAction } from './FormattingToolbar';

import { splitTextWithAutoLinks } from '../../core/connectors/wikilinks';

export interface RichInlineOptions {
  autoLinkTerms?: string[];
  onWikiLinkClick?: (target: string) => void;
}

export function getFormatWrapper(
  action: Extract<InlineFormatAction, { type: 'bold' | 'italic' | 'underline' | 'strike' | 'highlight' | 'code' | 'wikilink' | 'size' | 'color' }>
): { prefix: string; suffix: string } {
  switch (action.type) {
    case 'bold':
      return { prefix: '**', suffix: '**' };
    case 'italic':
      return { prefix: '*', suffix: '*' };
    case 'underline':
      return { prefix: '<u>', suffix: '</u>' };
    case 'strike':
      return { prefix: '~~', suffix: '~~' };
    case 'highlight':
      return { prefix: '==', suffix: '==' };
    case 'code':
      return { prefix: '`', suffix: '`' };
    case 'wikilink':
      return { prefix: '[[', suffix: ']]' };
    case 'size':
      return { prefix: `<span class="fmt-${action.size}">`, suffix: '</span>' };
    case 'color':
      if (action.color === 'default') return { prefix: '', suffix: '' };
      return { prefix: `<span class="fmt-color-${action.color}">`, suffix: '</span>' };
  }
}

export function stripInlineFormatting(text: string): string {
  return text
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, t: string, a?: string) => a ?? t)
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1$2')
    .replace(/~~([^~\n]+)~~/g, '$1')
    .replace(/==([^=\n]+)==/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/<\/?u>/g, '')
    .replace(/<span class="fmt-[a-z0-9-\s]+">([\s\S]*?)<\/span>/g, '$1');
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

function renderPlainWithAutoLinks(
  chunk: string,
  keyPrefix: string,
  opts?: RichInlineOptions
): React.ReactNode {
  if (!chunk || !opts?.autoLinkTerms?.length || !opts?.onWikiLinkClick) return chunk;
  const parts = splitTextWithAutoLinks(chunk, opts.autoLinkTerms);
  if (parts.length === 1 && parts[0].kind === 'text') return chunk;
  return parts.map((p, idx) =>
    p.kind === 'link' ? (
      <span
        key={`${keyPrefix}-al-${idx}`}
        role="button"
        tabIndex={0}
        className="fmt-wikilink"
        title={`跳转到知识点「${p.value}」`}
        onClick={(e) => {
          e.stopPropagation();
          opts.onWikiLinkClick?.(p.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            opts.onWikiLinkClick?.(p.value);
          }
        }}
      >
        {p.value}
      </span>
    ) : (
      p.value
    )
  );
}

/**
 * Render inline rich Markdown tokens (`[[wikilink]]`, `**bold**`, `*italic*`, `~~strike~~`, `<u>u</u>`,
 * `` `code` ``, `<span class="fmt-...">...</span>`, `#tag`) as true inline React nodes.
 */
export function renderRichInlineTokens(
  text: string,
  keyPrefix = 'ri',
  opts?: RichInlineOptions
): React.ReactNode {
  if (!text) return null;

  const tokenRe =
    /(\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|<u>([\s\S]*?)<\/u>|`([^`\n]+)`|<span class="(fmt-[a-z0-9-\s]+)">([\s\S]*?)<\/span>|\*([^*\n]+)\*|(#[\u4e00-\u9fffA-Za-z0-9_-]{1,20}))/g;

  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let idx = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > cursor) {
      nodes.push(renderPlainWithAutoLinks(text.slice(cursor, match.index), `${keyPrefix}-t-${idx}`, opts));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[2] !== undefined) {
      const target = match[2].trim();
      const label = (match[3] ?? match[2]).trim();
      nodes.push(
        <span
          key={key}
          role="button"
          tabIndex={0}
          className="fmt-wikilink"
          title={`双链跳转：${target}`}
          onClick={(e) => {
            e.stopPropagation();
            opts?.onWikiLinkClick?.(target);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              opts?.onWikiLinkClick?.(target);
            }
          }}
        >
          {label}
        </span>
      );
    } else if (match[4] !== undefined) {
      nodes.push(<strong key={key} className="font-semibold">{match[4]}</strong>);
    } else if (match[5] !== undefined) {
      nodes.push(<span key={key} className="fmt-s">{match[5]}</span>);
    } else if (match[6] !== undefined) {
      nodes.push(<span key={key} className="fmt-u">{match[6]}</span>);
    } else if (match[7] !== undefined) {
      nodes.push(<code key={key} className="fmt-code">{match[7]}</code>);
    } else if (match[8] !== undefined && match[9] !== undefined) {
      nodes.push(<span key={key} className={match[8]}>{match[9]}</span>);
    } else if (match[10] !== undefined) {
      nodes.push(<em key={key} className="fmt-i">{match[10]}</em>);
    } else if (match[11] !== undefined) {
      nodes.push(<span key={key} className="fmt-tag">{match[11]}</span>);
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    nodes.push(renderPlainWithAutoLinks(text.slice(cursor), `${keyPrefix}-tail`, opts));
  }
  return nodes.length === 1 ? nodes[0] : nodes;
}
