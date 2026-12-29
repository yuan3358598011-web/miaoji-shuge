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
      if (!action.color || action.color === 'amber') {
        return { prefix: '==', suffix: '==' };
      }
      return { prefix: `<span class="fmt-hl-${action.color}">`, suffix: '</span>' };
    case 'code':
      return { prefix: '`', suffix: '`' };
    case 'wikilink':
      if (action.url) return { prefix: '[', suffix: `](${action.url})` };
      if (action.target) return { prefix: `[[${action.target}|`, suffix: ']]' };
      return { prefix: '[[', suffix: ']]' };
    case 'size':
      if (action.size === 'base') return { prefix: '', suffix: '' };
      return { prefix: `<span class="fmt-${action.size}">`, suffix: '</span>' };
    case 'color':
      if (action.color === 'default') return { prefix: '', suffix: '' };
      return { prefix: `<span class="fmt-color-${action.color}">`, suffix: '</span>' };
  }
}

export function stripInlineFormatting(text: string): string {
  return text
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, t: string, a?: string) => a ?? t)
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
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
 * Render inline rich Markdown tokens (`[[wikilink]]`, `[label](https://...)`, `==highlight==`, `**bold**`, `*italic*`,
 * `~~strike~~`, `<u>u</u>`, `` `code` ``, `<span class="fmt-...">...</span>`, `#tag`) as true inline React nodes.
 */
export function renderRichInlineTokens(
  text: string,
  keyPrefix = 'ri',
  opts?: RichInlineOptions
): React.ReactNode {
  if (!text) return null;

  const tokenRe =
    /(\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|==([^=\n]+)==|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|<u>([\s\S]*?)<\/u>|`([^`\n]+)`|<span class="(fmt-[a-z0-9-\s]+)">([\s\S]*?)<\/span>|\*([^*\n]+)\*|(#[\u4e00-\u9fffA-Za-z0-9_-]{1,20}))/g;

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
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const label = match[4];
      const url = match[5];
      nodes.push(
        <a
          key={key}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="fmt-extlink"
          title={url}
          onClick={(e) => e.stopPropagation()}
        >
          {renderRichInlineTokens(label, `${key}-lbl`, opts ? { onWikiLinkClick: opts.onWikiLinkClick } : undefined)}
        </a>
      );
    } else if (match[6] !== undefined) {
      nodes.push(<mark key={key} className="fmt-hl">{match[6]}</mark>);
    } else if (match[7] !== undefined) {
      nodes.push(<strong key={key} className="fmt-b font-bold">{match[7]}</strong>);
    } else if (match[8] !== undefined) {
      nodes.push(<span key={key} className="fmt-s">{match[8]}</span>);
    } else if (match[9] !== undefined) {
      nodes.push(<span key={key} className="fmt-u">{match[9]}</span>);
    } else if (match[10] !== undefined) {
      nodes.push(<code key={key} className="fmt-code">{match[10]}</code>);
    } else if (match[11] !== undefined && match[12] !== undefined) {
      nodes.push(<span key={key} className={match[11]}>{match[12]}</span>);
    } else if (match[13] !== undefined) {
      nodes.push(<em key={key} className="fmt-i">{match[13]}</em>);
    } else if (match[14] !== undefined) {
      nodes.push(<span key={key} className="fmt-tag">{match[14]}</span>);
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    nodes.push(renderPlainWithAutoLinks(text.slice(cursor), `${keyPrefix}-tail`, opts));
  }
  return nodes.length === 1 ? nodes[0] : nodes;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Convert stored inline Markdown/span syntax into safe WYSIWYG HTML for contentEditable.
 * No raw `==`, `**`, `<u>`, or `<span class="fmt-...">` markers are shown to the user.
 */
export function inlineTokensToHtml(text: string): string {
  if (!text) return '';
  const tokenRe =
    /(\[\[([^\]|]+)(?:\|([^\]]+))?\]\]|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|==([^=\n]+)==|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|<u>([\s\S]*?)<\/u>|`([^`\n]+)`|<span class="(fmt-[a-z0-9-\s]+)">([\s\S]*?)<\/span>|\*([^*\n]+)\*|(#[\u4e00-\u9fffA-Za-z0-9_-]{1,20}))/g;

  let out = '';
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > cursor) {
      out += escapeHtml(text.slice(cursor, match.index)).replace(/\n/g, '<br>');
    }
    if (match[2] !== undefined) {
      const target = match[2].trim();
      const label = (match[3] ?? match[2]).trim();
      out += `<span class="fmt-wikilink" data-wiki="${escapeHtml(target)}">${escapeHtml(label)}</span>`;
    } else if (match[4] !== undefined && match[5] !== undefined) {
      const safeUrl = escapeHtml(match[5]);
      out += `<a class="fmt-extlink" href="${safeUrl}" data-href="${safeUrl}" target="_blank" rel="noopener noreferrer">${inlineTokensToHtml(match[4])}</a>`;
    } else if (match[6] !== undefined) {
      out += `<mark class="fmt-hl">${inlineTokensToHtml(match[6])}</mark>`;
    } else if (match[7] !== undefined) {
      out += `<strong class="fmt-b font-bold">${inlineTokensToHtml(match[7])}</strong>`;
    } else if (match[8] !== undefined) {
      out += `<span class="fmt-s">${inlineTokensToHtml(match[8])}</span>`;
    } else if (match[9] !== undefined) {
      out += `<span class="fmt-u">${inlineTokensToHtml(match[9])}</span>`;
    } else if (match[10] !== undefined) {
      out += `<code class="fmt-code">${escapeHtml(match[10])}</code>`;
    } else if (match[11] !== undefined && match[12] !== undefined) {
      out += `<span class="${escapeHtml(match[11])}">${inlineTokensToHtml(match[12])}</span>`;
    } else if (match[13] !== undefined) {
      out += `<em class="fmt-i">${inlineTokensToHtml(match[13])}</em>`;
    } else if (match[14] !== undefined) {
      out += `<span class="fmt-tag">${escapeHtml(match[14])}</span>`;
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < text.length) {
    out += escapeHtml(text.slice(cursor)).replace(/\n/g, '<br>');
  }
  return out;
}

function serializeDomNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? '';
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (tag === 'BR') return '\n';

  const inner = Array.from(el.childNodes).map(serializeDomNode).join('');
  if (!inner) return '';

  // Check colored highlight spans BEFORE generic MARK/fmt-hl
  const hlColorClass = Array.from(el.classList).find((c) =>
    c === 'fmt-hl-teal' || c === 'fmt-hl-crimson' || c === 'fmt-hl-slate'
  );
  if (hlColorClass) {
    return `<span class="${hlColorClass}">${inner}</span>`;
  }
  if (tag === 'MARK' || el.classList.contains('fmt-hl') || el.classList.contains('fmt-hl-amber')) {
    return `==${inner}==`;
  }
  if (tag === 'STRONG' || tag === 'B' || el.classList.contains('fmt-b')) {
    return `**${inner}**`;
  }
  if (tag === 'EM' || tag === 'I' || el.classList.contains('fmt-i')) {
    return `*${inner}*`;
  }
  if (tag === 'U' || el.classList.contains('fmt-u')) {
    return `<u>${inner}</u>`;
  }
  if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE' || el.classList.contains('fmt-s')) {
    return `~~${inner}~~`;
  }
  if (tag === 'CODE' || el.classList.contains('fmt-code')) {
    return `\`${inner}\``;
  }
  if (tag === 'A' || el.classList.contains('fmt-extlink')) {
    const href = (el.getAttribute('data-href') ?? el.getAttribute('href') ?? '').trim();
    return href ? `[${inner}](${href})` : inner;
  }
  if (el.classList.contains('fmt-wikilink')) {
    const target = el.getAttribute('data-wiki') ?? inner;
    return target === inner ? `[[${target}]]` : `[[${target}|${inner}]]`;
  }
  if (el.classList.contains('fmt-tag')) {
    return inner;
  }
  if (tag === 'SPAN') {
    const fmtClass = Array.from(el.classList).find(
      (c) => c === 'fmt-sm' || c === 'fmt-md' || c === 'fmt-lg' || c === 'fmt-xl' || c.startsWith('fmt-color-')
    );
    if (fmtClass) {
      return `<span class="${fmtClass}">${inner}</span>`;
    }
  }
  if (tag === 'DIV' || tag === 'P') {
    return `${inner}\n`;
  }
  return inner;
}

/**
 * Serialize a contentEditable root element back to our stored inline Markdown/span syntax.
 */
export function htmlToInlineMarkdown(root: HTMLElement): string {
  const raw = Array.from(root.childNodes).map(serializeDomNode).join('');
  return raw.replace(/\u00a0/g, ' ').replace(/\n+$/g, '');
}
