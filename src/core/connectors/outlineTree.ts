import type { OutlineNode } from '../domain/types';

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
    const bulletMatch = trimmed.match(/^(?:[-*]|\d+\.)\s+(.+)$/);
    if (bulletMatch) {
      const body = bulletMatch[1];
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
