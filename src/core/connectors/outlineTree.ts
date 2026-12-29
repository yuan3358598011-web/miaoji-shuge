import type { OutlineNode, RichBlock } from '../domain/types';

export interface StructuredOutlineNode extends OutlineNode {
  /** Original 0-based line index inside structuredNoteMd */
  lineIdx: number;
  /** Original note line index inside structuredNoteMd, if any */
  noteLineIdx?: number;
  children: StructuredOutlineNode[];
}

export type NoteSegment =
  | { kind: 'heading'; level: 2 | 3 | 4; text: string; lineIdx: number }
  | { kind: 'callout'; calloutType: string; title: string; lineIdx: number }
  | { kind: 'blockquote'; text: string; lineIdx: number }
  | { kind: 'outline'; items: StructuredOutlineNode[]; lineIdx: number }
  | { kind: 'paragraph'; text: string; lineIdx: number };

function leadingIndentWidth(rawLine: string): number {
  let width = 0;
  for (let i = 0; i < rawLine.length; i += 1) {
    const ch = rawLine[i];
    if (ch === ' ') width += 1;
    else if (ch === '\t') width += 2;
    else break;
  }
  return width;
}

/**
 * Parse structuredNoteMd into ordered segments while strictly preserving
 * indentation depth for nested bullet outlines and attaching `注：` notes
 * to their parent OutlineNode.
 */
export function parseStructuredNoteToSegments(
  md: string,
  chapterId: string
): NoteSegment[] {
  const lines = md.split('\n');
  const segments: NoteSegment[] = [];

  let currentOutline: StructuredOutlineNode[] | null = null;
  let outlineStartLine = 0;
  let stack: Array<{ indent: number; node: StructuredOutlineNode }> = [];

  const flushOutline = () => {
    if (currentOutline && currentOutline.length > 0) {
      segments.push({
        kind: 'outline',
        items: currentOutline,
        lineIdx: outlineStartLine,
      });
    }
    currentOutline = null;
    stack = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Headings
    const headingMatch = trimmed.match(/^(#{2,4})\s+(.+)$/);
    if (headingMatch) {
      flushOutline();
      const level = Math.min(4, Math.max(2, headingMatch[1].length)) as 2 | 3 | 4;
      segments.push({ kind: 'heading', level, text: headingMatch[2].trim(), lineIdx: i });
      continue;
    }

    // Callouts & Blockquotes
    if (trimmed.startsWith('>')) {
      flushOutline();
      const rawQuote = trimmed.replace(/^>\s?/, '');
      const calloutMatch = rawQuote.match(/^\[!([a-zA-Z]+)\]\s*(.*)$/);
      if (calloutMatch) {
        segments.push({
          kind: 'callout',
          calloutType: calloutMatch[1].toUpperCase(),
          title: calloutMatch[2].trim() || calloutMatch[1].toUpperCase(),
          lineIdx: i,
        });
      } else {
        segments.push({ kind: 'blockquote', text: rawQuote, lineIdx: i });
      }
      continue;
    }

    const indent = leadingIndentWidth(raw);

    // Attach Mubu-style `注：` lines directly to the nearest preceding outline node
    const noteMatch = trimmed.match(/^注[:：]\s*(.+)$/);
    if (noteMatch && stack.length > 0) {
      const target = stack[stack.length - 1].node;
      target.note = target.note ? `${target.note} ${noteMatch[1].trim()}` : noteMatch[1].trim();
      target.noteLineIdx = i;
      continue;
    }

    // Bullet item (`- `, `* `, or `1. `)
    const bulletMatch = trimmed.match(/^(?:[-*]|\d+\.)(?:\s+(.*))?$/);
    if (bulletMatch) {
      const body = bulletMatch[1] ?? '';
      const node: StructuredOutlineNode = {
        id: `note-${chapterId}-${i}`,
        text: body,
        lineIdx: i,
        children: [],
      };

      if (!currentOutline) {
        currentOutline = [];
        outlineStartLine = i;
      }

      while (stack.length > 0 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }

      if (stack.length === 0) {
        currentOutline.push(node);
      } else {
        stack[stack.length - 1].node.children.push(node);
      }
      stack.push({ indent, node });
      continue;
    }

    // Non-bullet plain paragraph
    flushOutline();
    segments.push({ kind: 'paragraph', text: trimmed, lineIdx: i });
  }

  flushOutline();
  return segments;
}

export function countOutlineNodesRecursive(nodes: OutlineNode[]): number {
  let count = 0;
  const walk = (list: OutlineNode[]) => {
    for (const n of list) {
      count += 1;
      if (n.children.length > 0) walk(n.children);
    }
  };
  walk(nodes);
  return count;
}

export function maxOutlineDepth(nodes: OutlineNode[]): number {
  let max = 0;
  const walk = (list: OutlineNode[], depth: number) => {
    for (const n of list) {
      if (depth > max) max = depth;
      if (n.children.length > 0) walk(n.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return max;
}

export function createOutlineNodeId(prefix = 'on'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Serialize an OutlineNode forest back into 2-space indented Markdown,
 * keeping `注：` notes attached under their parent node.
 */
export function serializeOutlineToMarkdown(
  nodes: OutlineNode[],
  chapterTitle?: string
): string {
  const lines: string[] = [];
  if (chapterTitle && chapterTitle.trim()) {
    lines.push(`## ${chapterTitle.trim()}`);
  }
  const walk = (list: OutlineNode[], depth: number) => {
    const indent = '  '.repeat(depth);
    for (const n of list) {
      const text = n.text.replace(/\n+/g, ' ').trim();
      lines.push(`${indent}- ${text || '未命名节点'}`);
      if (n.note && n.note.trim()) {
        lines.push(`${indent}  注：${n.note.replace(/\n+/g, ' ').trim()}`);
      }
      if (n.children.length > 0) walk(n.children, depth + 1);
    }
  };
  walk(nodes, 0);
  return lines.join('\n');
}

export interface OutlineLookupResult {
  node: OutlineNode;
  siblings: OutlineNode[];
  index: number;
  path: OutlineNode[];
}

export function findOutlineNode(
  nodes: OutlineNode[],
  targetId: string,
  path: OutlineNode[] = []
): OutlineLookupResult | null {
  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    if (n.id === targetId) {
      return { node: n, siblings: nodes, index: i, path: [...path, n] };
    }
    if (n.children.length > 0) {
      const found = findOutlineNode(n.children, targetId, [...path, n]);
      if (found) return found;
    }
  }
  return null;
}

export function cloneOutlineTree(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.map((n) => ({
    id: n.id,
    text: n.text,
    ...(n.note ? { note: n.note } : {}),
    children: cloneOutlineTree(n.children),
  }));
}

export function updateOutlineNodeText(
  nodes: OutlineNode[],
  targetId: string,
  text: string
): OutlineNode[] {
  return nodes.map((n) => {
    if (n.id === targetId) return { ...n, text };
    if (n.children.length > 0) {
      return { ...n, children: updateOutlineNodeText(n.children, targetId, text) };
    }
    return n;
  });
}

export function updateOutlineNodeNote(
  nodes: OutlineNode[],
  targetId: string,
  note: string
): OutlineNode[] {
  const trimmed = note.trim();
  return nodes.map((n) => {
    if (n.id === targetId) {
      if (!trimmed) {
        const { note: _removed, ...rest } = n;
        return { ...rest, children: n.children };
      }
      return { ...n, note: trimmed };
    }
    if (n.children.length > 0) {
      return { ...n, children: updateOutlineNodeNote(n.children, targetId, note) };
    }
    return n;
  });
}

/**
 * Mubu `Enter` action: inserts a new sibling immediately after `targetId`.
 */
export function insertOutlineSiblingAfter(
  nodes: OutlineNode[],
  targetId: string,
  text = ''
): { next: OutlineNode[]; newId: string } {
  const next = cloneOutlineTree(nodes);
  const newId = createOutlineNodeId();
  const newNode: OutlineNode = { id: newId, text, children: [] };
  const found = findOutlineNode(next, targetId);
  if (!found) {
    next.push(newNode);
    return { next, newId };
  }
  found.siblings.splice(found.index + 1, 0, newNode);
  return { next, newId };
}

/**
 * Adds a new child node under `parentId`.
 */
export function insertOutlineChild(
  nodes: OutlineNode[],
  parentId: string,
  text = ''
): { next: OutlineNode[]; newId: string } {
  const next = cloneOutlineTree(nodes);
  const newId = createOutlineNodeId();
  const newNode: OutlineNode = { id: newId, text, children: [] };
  const found = findOutlineNode(next, parentId);
  if (!found) {
    next.push(newNode);
    return { next, newId };
  }
  found.node.children.push(newNode);
  return { next, newId };
}

/**
 * Mubu `Tab` action: indents node as the last child of its previous sibling.
 */
export function indentOutlineNode(
  nodes: OutlineNode[],
  targetId: string
): OutlineNode[] {
  const next = cloneOutlineTree(nodes);
  const found = findOutlineNode(next, targetId);
  if (!found || found.index === 0) return nodes;
  const prevSibling = found.siblings[found.index - 1];
  const [moved] = found.siblings.splice(found.index, 1);
  prevSibling.children.push(moved);
  return next;
}

/**
 * Mubu `Shift+Tab` action: outdents node to become the sibling right after its parent.
 */
export function outdentOutlineNode(
  nodes: OutlineNode[],
  targetId: string
): OutlineNode[] {
  const next = cloneOutlineTree(nodes);
  const found = findOutlineNode(next, targetId);
  if (!found || found.path.length < 2) return nodes;
  const parent = found.path[found.path.length - 2];
  const grandFound = findOutlineNode(next, parent.id);
  if (!grandFound) return nodes;
  const [moved] = found.siblings.splice(found.index, 1);
  grandFound.siblings.splice(grandFound.index + 1, 0, moved);
  return next;
}

/**
 * Removes a node by ID. Returns the node ID that should receive focus next.
 */
export function deleteOutlineNode(
  nodes: OutlineNode[],
  targetId: string
): { next: OutlineNode[]; focusId: string | null } {
  const flatIds: string[] = [];
  const collect = (list: OutlineNode[]) => {
    for (const n of list) {
      flatIds.push(n.id);
      if (n.children.length > 0) collect(n.children);
    }
  };
  collect(nodes);
  const flatIdx = flatIds.indexOf(targetId);
  const focusId = flatIdx > 0 ? flatIds[flatIdx - 1] : flatIds[1] ?? null;

  const next = cloneOutlineTree(nodes);
  const found = findOutlineNode(next, targetId);
  if (!found) return { next: nodes, focusId: null };
  found.siblings.splice(found.index, 1);
  return { next, focusId };
}

/**
 * Extract an editable OutlineNode[] forest from structuredNoteMd,
 * falling back to converting existing note segments cleanly.
 */
export function extractEditableOutlineFromMarkdown(
  md: string,
  chapterId: string
): OutlineNode[] {
  if (!md.trim()) return [];
  const segs = parseStructuredNoteToSegments(md, chapterId);
  const nodes: OutlineNode[] = [];
  for (const seg of segs) {
    if (seg.kind === 'outline') {
      const stripMeta = (list: StructuredOutlineNode[]): OutlineNode[] =>
        list.map((n) => ({
          id: n.id,
          text: n.text,
          ...(n.note ? { note: n.note } : {}),
          children: stripMeta(n.children),
        }));
      nodes.push(...stripMeta(seg.items));
    } else if (seg.kind === 'heading' && seg.level >= 3) {
      nodes.push({
        id: `note-${chapterId}-${seg.lineIdx}`,
        text: seg.text,
        children: [],
      });
    } else if (seg.kind === 'paragraph' || seg.kind === 'blockquote') {
      nodes.push({
        id: `note-${chapterId}-${seg.lineIdx}`,
        text: seg.text,
        children: [],
      });
    }
  }
  return nodes;
}

export type NoteWithTableChunk =
  | { kind: 'outline'; markdown: string }
  | { kind: 'table'; headers: string[]; rows: string[][] };

function stripBulletPrefix(line: string): string {
  return line.replace(/^\s*(?:[-*•+]\s+)/, '').trim();
}

function isTableRowLine(line: string): boolean {
  const s = stripBulletPrefix(line);
  return s.startsWith('|') && s.endsWith('|') && s.split('|').length >= 3;
}

function isTableSeparatorLine(line: string): boolean {
  const s = stripBulletPrefix(line);
  if (!isTableRowLine(s)) return false;
  const cells = s
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function parseTableCells(line: string): string[] {
  const s = stripBulletPrefix(line);
  return s
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim());
}

/**
 * Splits a structured note Markdown string into alternating `outline` and `table` chunks,
 * recognizing both plain Markdown pipe tables and bullet-prefixed table rows (`- | a | b |`).
 */
export function splitMarkdownNoteWithTables(md: string): NoteWithTableChunk[] {
  const lines = md.split(/\r?\n/);
  const chunks: NoteWithTableChunk[] = [];
  let outlineBuf: string[] = [];

  const flushOutline = () => {
    const joined = outlineBuf.join('\n').trim();
    if (joined) chunks.push({ kind: 'outline', markdown: joined });
    outlineBuf = [];
  };

  let i = 0;
  while (i < lines.length) {
    if (
      i + 1 < lines.length &&
      isTableRowLine(lines[i]) &&
      isTableSeparatorLine(lines[i + 1])
    ) {
      flushOutline();
      const headers = parseTableCells(lines[i]);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && isTableRowLine(lines[i])) {
        if (!isTableSeparatorLine(lines[i])) {
          rows.push(parseTableCells(lines[i]));
        }
        i += 1;
      }
      chunks.push({ kind: 'table', headers, rows });
      continue;
    }
    outlineBuf.push(lines[i]);
    i += 1;
  }

  flushOutline();
  return chunks;
}

export interface CaretSplitInfo {
  beforeMarkdown: string;
  afterMarkdown: string;
  isAtStart: boolean;
  isAtEnd: boolean;
}

export function spliceMarkdownTableAfterLine(
  md: string,
  targetLineIdx: number,
  mdTable: string,
  split?: CaretSplitInfo | null
): string {
  const lines = md.split(/\r?\n/);
  if (targetLineIdx < 0 || targetLineIdx >= lines.length) {
    return md.trimEnd() ? `${md.trimEnd()}\n\n${mdTable}\n` : `${mdTable}\n`;
  }

  if (split) {
    if (split.isAtStart && split.afterMarkdown.trim().length > 0) {
      const before = lines.slice(0, targetLineIdx).join('\n').trimEnd();
      const after = lines.slice(targetLineIdx).join('\n').trimStart();
      return before ? `${before}\n\n${mdTable}\n\n${after}` : `${mdTable}\n\n${after}`;
    }
    if (
      !split.isAtStart &&
      !split.isAtEnd &&
      split.beforeMarkdown.trim().length > 0 &&
      split.afterMarkdown.trim().length > 0
    ) {
      const rawLine = lines[targetLineIdx];
      const bulletMatch = rawLine.match(/^(\s*(?:[-*•+]|\d+\.)\s+)/);
      const headingMatch = !bulletMatch ? rawLine.match(/^(\s*#{1,6}\s+)/) : null;
      const linePrefix = bulletMatch?.[1] ?? headingMatch?.[1] ?? '';
      const firstLine = `${linePrefix}${split.beforeMarkdown.trimEnd()}`;
      const secondLine = `${linePrefix}${split.afterMarkdown.trimStart()}`;
      const before = [...lines.slice(0, targetLineIdx), firstLine].join('\n').trimEnd();
      const after = [secondLine, ...lines.slice(targetLineIdx + 1)].join('\n').trimStart();
      return after ? `${before}\n\n${mdTable}\n\n${after}` : `${before}\n\n${mdTable}\n`;
    }
  }

  let insertAt = targetLineIdx + 1;
  while (insertAt < lines.length && /^注[:：]\s*/.test(lines[insertAt].trim())) {
    insertAt += 1;
  }
  const before = lines.slice(0, insertAt).join('\n').trimEnd();
  const after = lines.slice(insertAt).join('\n').trimStart();
  if (!after) {
    return `${before}\n\n${mdTable}\n`;
  }
  return `${before}\n\n${mdTable}\n\n${after}`;
}

export function insertTableIntoNoteMarkdown(
  md: string,
  mdTable: string,
  chapterId: string,
  activeEditorId?: string,
  activeEditorText?: string,
  split?: CaretSplitInfo | null
): string {
  const chunks = splitMarkdownNoteWithTables(md);
  const hasTables = chunks.some((c) => c.kind === 'table');

  if (!hasTables) {
    if (activeEditorId) {
      const prefix = `note-${chapterId}-`;
      if (activeEditorId.startsWith(prefix)) {
        const lineIdx = Number(activeEditorId.slice(prefix.length));
        if (Number.isInteger(lineIdx) && lineIdx >= 0) {
          return spliceMarkdownTableAfterLine(md, lineIdx, mdTable, split);
        }
      }
    }
    const cleanNeedle = activeEditorText?.trim();
    if (cleanNeedle) {
      const lines = md.split(/\r?\n/);
      const matchedIdx = lines.findIndex((l) => stripBulletPrefix(l) === cleanNeedle);
      if (matchedIdx >= 0) {
        return spliceMarkdownTableAfterLine(md, matchedIdx, mdTable, split);
      }
    }
    return md.trimEnd() ? `${md.trimEnd()}\n\n${mdTable}\n` : `${mdTable}\n`;
  }

  const serializeChunk = (c: NoteWithTableChunk): string => {
    if (c.kind === 'outline') return c.markdown;
    const head = `| ${c.headers.join(' | ')} |`;
    const sep = `| ${c.headers.map(() => '---').join(' | ')} |`;
    const body = c.rows.map((r) => `| ${r.join(' | ')} |`);
    return [head, sep, ...body].join('\n');
  };

  if (activeEditorId) {
    for (let ci = 0; ci < chunks.length; ci += 1) {
      const chunk = chunks[ci];
      if (chunk.kind !== 'outline') continue;
      const prefix = `note-${chapterId}-c${ci}-`;
      if (activeEditorId.startsWith(prefix)) {
        const localLineIdx = Number(activeEditorId.slice(prefix.length));
        if (Number.isInteger(localLineIdx) && localLineIdx >= 0) {
          const updated = chunks.map((c, idx) =>
            idx === ci && c.kind === 'outline'
              ? { kind: 'outline' as const, markdown: spliceMarkdownTableAfterLine(c.markdown, localLineIdx, mdTable, split) }
              : c
          );
          return `${updated.map(serializeChunk).join('\n\n').trimEnd()}\n`;
        }
      }
    }
  }

  const cleanNeedle = activeEditorText?.trim();
  if (cleanNeedle) {
    for (let ci = 0; ci < chunks.length; ci += 1) {
      const chunk = chunks[ci];
      if (chunk.kind !== 'outline') continue;
      const lines = chunk.markdown.split(/\r?\n/);
      const matchedIdx = lines.findIndex((l) => stripBulletPrefix(l) === cleanNeedle);
      if (matchedIdx >= 0) {
        const updated = chunks.map((c, idx) =>
          idx === ci && c.kind === 'outline'
            ? { kind: 'outline' as const, markdown: spliceMarkdownTableAfterLine(c.markdown, matchedIdx, mdTable, split) }
            : c
        );
        return `${updated.map(serializeChunk).join('\n\n').trimEnd()}\n`;
      }
    }
  }

  return md.trimEnd() ? `${md.trimEnd()}\n\n${mdTable}\n` : `${mdTable}\n`;
}

export function spliceMarkdownBulletAtLine(
  md: string,
  targetLineIdx: number,
  split?: CaretSplitInfo | null
): { markdown: string; insertedLineIdx: number } {
  const lines = md.split(/\r?\n/);
  if (targetLineIdx < 0 || targetLineIdx >= lines.length) {
    const trimmedEnd = md.trimEnd();
    if (!trimmedEnd) {
      return { markdown: '- ', insertedLineIdx: 0 };
    }
    const nextLines = [...trimmedEnd.split(/\r?\n/), '- '];
    return { markdown: nextLines.join('\n'), insertedLineIdx: nextLines.length - 1 };
  }

  const rawLine = lines[targetLineIdx];
  const indentMatch = rawLine.match(/^(\s*)/);
  const indent = indentMatch?.[1] ?? '';

  if (split) {
    if (split.isAtStart && split.afterMarkdown.trim().length > 0) {
      const nextLines = [...lines];
      nextLines.splice(targetLineIdx, 0, `${indent}- `);
      return { markdown: nextLines.join('\n'), insertedLineIdx: targetLineIdx };
    }
    if (
      !split.isAtStart &&
      !split.isAtEnd &&
      split.beforeMarkdown.trim().length > 0 &&
      split.afterMarkdown.trim().length > 0
    ) {
      const bulletMatch = rawLine.match(/^(\s*(?:[-*•+]|\d+\.)\s+)/);
      const headingMatch = !bulletMatch ? rawLine.match(/^(\s*#{1,6}\s+)/) : null;
      const linePrefix = bulletMatch?.[1] ?? headingMatch?.[1] ?? `${indent}- `;
      const firstLine = `${linePrefix}${split.beforeMarkdown.trimEnd()}`;
      const secondLine = `${indent}- ${split.afterMarkdown.trimStart()}`;
      const nextLines = [...lines];
      nextLines.splice(targetLineIdx, 1, firstLine, `${indent}- `, secondLine);
      return { markdown: nextLines.join('\n'), insertedLineIdx: targetLineIdx + 1 };
    }
  }

  let insertAt = targetLineIdx + 1;
  while (insertAt < lines.length && /^注[:：]\s*/.test(lines[insertAt].trim())) {
    insertAt += 1;
  }
  const nextLines = [...lines];
  nextLines.splice(insertAt, 0, `${indent}- `);
  return { markdown: nextLines.join('\n'), insertedLineIdx: insertAt };
}

export function insertBulletIntoNoteMarkdown(
  md: string,
  chapterId: string,
  activeEditorId?: string,
  activeEditorText?: string,
  split?: CaretSplitInfo | null
): { markdown: string; insertedNodeId: string } {
  if (!md.trim()) {
    return { markdown: '- ', insertedNodeId: `note-${chapterId}-0` };
  }

  const chunks = splitMarkdownNoteWithTables(md);
  const hasTables = chunks.some((c) => c.kind === 'table');

  if (!hasTables) {
    if (activeEditorId) {
      const prefix = `note-${chapterId}-`;
      if (activeEditorId.startsWith(prefix)) {
        const lineIdx = Number(activeEditorId.slice(prefix.length));
        if (Number.isInteger(lineIdx) && lineIdx >= 0) {
          const res = spliceMarkdownBulletAtLine(md, lineIdx, split);
          return { markdown: res.markdown, insertedNodeId: `note-${chapterId}-${res.insertedLineIdx}` };
        }
      }
    }
    const cleanNeedle = activeEditorText?.trim();
    if (cleanNeedle) {
      const lines = md.split(/\r?\n/);
      const matchedIdx = lines.findIndex((l) => stripBulletPrefix(l) === cleanNeedle);
      if (matchedIdx >= 0) {
        const res = spliceMarkdownBulletAtLine(md, matchedIdx, split);
        return { markdown: res.markdown, insertedNodeId: `note-${chapterId}-${res.insertedLineIdx}` };
      }
    }
    const lines = md.trimEnd().split(/\r?\n/);
    const nextMd = `${lines.join('\n')}\n- `;
    return { markdown: nextMd, insertedNodeId: `note-${chapterId}-${lines.length}` };
  }

  const serializeChunk = (c: NoteWithTableChunk): string => {
    if (c.kind === 'outline') return c.markdown;
    const head = `| ${c.headers.join(' | ')} |`;
    const sep = `| ${c.headers.map(() => '---').join(' | ')} |`;
    const body = c.rows.map((r) => `| ${r.join(' | ')} |`);
    return [head, sep, ...body].join('\n');
  };

  if (activeEditorId) {
    for (let ci = 0; ci < chunks.length; ci += 1) {
      const chunk = chunks[ci];
      if (chunk.kind !== 'outline') continue;
      const prefix = `note-${chapterId}-c${ci}-`;
      if (activeEditorId.startsWith(prefix)) {
        const localLineIdx = Number(activeEditorId.slice(prefix.length));
        if (Number.isInteger(localLineIdx) && localLineIdx >= 0) {
          const res = spliceMarkdownBulletAtLine(chunk.markdown, localLineIdx, split);
          const updated = chunks.map((c, idx) =>
            idx === ci && c.kind === 'outline'
              ? { kind: 'outline' as const, markdown: res.markdown }
              : c
          );
          return {
            markdown: updated.map(serializeChunk).join('\n\n'),
            insertedNodeId: `note-${chapterId}-c${ci}-${res.insertedLineIdx}`,
          };
        }
      }
    }
  }

  const cleanNeedle = activeEditorText?.trim();
  if (cleanNeedle) {
    for (let ci = 0; ci < chunks.length; ci += 1) {
      const chunk = chunks[ci];
      if (chunk.kind !== 'outline') continue;
      const lines = chunk.markdown.split(/\r?\n/);
      const matchedIdx = lines.findIndex((l) => stripBulletPrefix(l) === cleanNeedle);
      if (matchedIdx >= 0) {
        const res = spliceMarkdownBulletAtLine(chunk.markdown, matchedIdx, split);
        const updated = chunks.map((c, idx) =>
          idx === ci && c.kind === 'outline'
            ? { kind: 'outline' as const, markdown: res.markdown }
            : c
        );
        return {
          markdown: updated.map(serializeChunk).join('\n\n'),
          insertedNodeId: `note-${chapterId}-c${ci}-${res.insertedLineIdx}`,
        };
      }
    }
  }

  const lines = md.trimEnd().split(/\r?\n/);
  return {
    markdown: `${lines.join('\n')}\n- `,
    insertedNodeId: `note-${chapterId}-${lines.length}`,
  };
}

export function insertBlockAtCursor(
  blocks: RichBlock[],
  newBlock: RichBlock,
  activeEditorId?: string,
  split?: CaretSplitInfo | null
): RichBlock[] {
  const next = [...blocks];
  if (activeEditorId) {
    const idx = next.findIndex(
      (b) => b.id === activeEditorId || (b.type === 'outline' && findOutlineNode(b.items, activeEditorId) !== null)
    );
    if (idx >= 0) {
      const target = next[idx];
      if (target.type === 'paragraph' && target.id === activeEditorId && split) {
        if (split.isAtStart && split.afterMarkdown.trim().length > 0) {
          next.splice(idx, 0, newBlock);
          return next;
        }
        if (
          !split.isAtStart &&
          !split.isAtEnd &&
          split.beforeMarkdown.trim().length > 0 &&
          split.afterMarkdown.trim().length > 0
        ) {
          const beforeParagraph: RichBlock = {
            ...target,
            text: split.beforeMarkdown,
          };
          const afterParagraph: RichBlock = {
            id: `${target.id}-split-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            type: 'paragraph',
            text: split.afterMarkdown,
          };
          next.splice(idx, 1, beforeParagraph, newBlock, afterParagraph);
          return next;
        }
      }
      next.splice(idx + 1, 0, newBlock);
      return next;
    }
  }
  next.push(newBlock);
  return next;
}

export function insertTableIntoBlocks(
  blocks: RichBlock[],
  tableBlock: RichBlock,
  activeEditorId?: string,
  split?: CaretSplitInfo | null
): RichBlock[] {
  return insertBlockAtCursor(blocks, tableBlock, activeEditorId, split);
}

