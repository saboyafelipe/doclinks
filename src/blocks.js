// Splits GitHub Flavored Markdown into the blocks that can hold links or
// anchors. Code blocks and front matter are left out.

const FENCE = /^(`{3,}(?=[^`]*$)|~{3,})/;
const ATX_HEADING = /^#{1,6}(?=[ \t]|$)/;
const SETEXT_UNDERLINE = /^(=+|-+)[ \t]*$/;
const THEMATIC_BREAK = /^([-*_])[ \t]*(\1[ \t]*){2,}$/;
const LIST_MARKER = /^([-+*]|\d{1,9}[.)])(?=[ \t]|$)/;
const FOOTNOTE = /^\[\^[^\]\s]+\]:/;
const DEFINITION =
  /^\[(?!\^)((?:[^\[\]\\]|\\.)*[^\s\[\]\\](?:[^\[\]\\]|\\.)*)\]:\s*(<(?:[^<>\n\\]|\\.)*>|[^\s<]\S*)(?:[ \t]+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?[ \t]*$/;
const DEFINITION_LABEL = /^\[(?!\^)(?:[^\[\]\\]|\\.)+\]:[ \t]*$/;

const HTML_BLOCK_TAGS =
  'address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|' +
  'dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|' +
  'hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|' +
  'search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul';

// Start and end conditions of HTML blocks, in the order of the specification.
const HTML_BLOCKS = [
  { start: /^<(?:pre|script|style|textarea)(?:[\s>]|$)/i, end: /<\/(?:pre|script|style|textarea)>/i },
  { start: /^<!--/, end: /-->/ },
  { start: /^<\?/, end: /\?>/ },
  { start: /^<![a-z]/i, end: />/ },
  { start: /^<!\[CDATA\[/, end: /\]\]>/ },
  { start: new RegExp(`^</?(?:${HTML_BLOCK_TAGS})(?:[\\s>]|/>|$)`, 'i'), end: null },
  {
    start: /^<(?:[a-z][a-z0-9-]*(?:\s+[a-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?|\/[a-z][a-z0-9-]*\s*)>\s*$/i,
    end: null,
    cannotInterruptParagraph: true,
  },
];

export function normalizeLabel(label) {
  return label.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Returns the blocks in document order, each as `{ type, line, text }`, and the
 * link reference definitions, a map from label to `{ destination, line }` with the
 * destination as it was written. `type` is `heading`, `html` or `text`; `line` is
 * the 1-based line where the block starts.
 */
export function parseBlocks(markdown) {
  const lines = markdown.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  const blocks = [];
  const definitions = new Map();
  let containers = [];
  let leaf = null;

  const closeLeaf = () => {
    if (leaf?.type === 'text' || leaf?.type === 'html') {
      blocks.push({ type: leaf.type, line: leaf.line, text: leaf.lines.join('\n') });
    }
    leaf = null;
  };

  const define = (text, line) => {
    const match = DEFINITION.exec(text);
    if (!match) return false;
    const label = normalizeLabel(match[1]);
    if (!definitions.has(label)) definitions.set(label, { destination: match[2], line });
    return true;
  };

  const continueText = (text) => {
    // A definition can have its destination on the line after the label.
    const isLabel = leaf.lines.length === 1 && DEFINITION_LABEL.test(leaf.lines[0]);
    if (isLabel && define(`${leaf.lines[0]}\n${text}`, leaf.line)) leaf = null;
    else leaf.lines.push(text);
  };

  for (let index = frontMatterLength(lines); index < lines.length; index++) {
    const line = index + 1;
    const cursor = new Cursor(lines[index]);

    let matched = 0;
    while (matched < containers.length && cursor.enter(containers[matched])) matched++;
    const allMatched = matched === containers.length;
    // Tabs are not spaces in an anchor, so HTML keeps the line as it was written.
    const htmlLine = () => (containers.length ? cursor.text : lines[index]);

    if (allMatched && leaf?.type === 'fence') {
      if (cursor.indent < 4 && leaf.close.test(cursor.rest)) leaf = null;
      continue;
    }
    if (allMatched && leaf?.type === 'html') {
      if (leaf.end || !cursor.blank) leaf.lines.push(htmlLine());
      if (leaf.end ? leaf.end.test(cursor.rest) : cursor.blank) closeLeaf();
      continue;
    }
    if (leaf && leaf.type !== 'text') closeLeaf();

    // Containers that this line opens.
    let opened = false;
    const leaveUnmatched = () => {
      if (!opened) {
        closeLeaf();
        containers = containers.slice(0, matched);
        opened = true;
      }
    };
    while (cursor.indent < 4) {
      if (cursor.rest.startsWith('>')) {
        leaveUnmatched();
        const quote = { type: 'quote' };
        cursor.enter(quote);
        containers.push(quote);
        continue;
      }
      const footnote = FOOTNOTE.exec(cursor.rest)?.[0];
      if (footnote) {
        leaveUnmatched();
        cursor.takeMarker(footnote);
        containers.push({ type: 'item', width: 4 });
        continue;
      }
      const marker = LIST_MARKER.exec(cursor.rest)?.[1];
      if (!marker || THEMATIC_BREAK.test(cursor.rest)) break;
      if (leaf && allMatched && !opened) {
        if (SETEXT_UNDERLINE.test(cursor.rest)) break;
        const empty = cursor.rest.slice(marker.length).trim() === '';
        if (empty || (/\d/.test(marker) && parseInt(marker, 10) !== 1)) break;
      }
      leaveUnmatched();
      containers.push({ type: 'item', width: cursor.takeMarker(marker) });
    }

    const { rest, indent, blank } = cursor;
    if (blank) {
      closeLeaf();
      if (!allMatched) containers = containers.slice(0, matched);
      continue;
    }
    if (indent >= 4) {
      if (leaf) continueText(rest);
      else if (!opened) containers = containers.slice(0, matched);
      continue;
    }

    const underline = SETEXT_UNDERLINE.test(rest);
    if (underline && leaf && allMatched && !opened) {
      blocks.push({ type: 'heading', line: leaf.line, text: leaf.lines.join('\n').trim() });
      leaf = null;
      continue;
    }

    const html = HTML_BLOCKS.find(
      ({ start, cannotInterruptParagraph }) => start.test(rest) && !(leaf && cannotInterruptParagraph),
    );
    const fence = FENCE.exec(rest)?.[1];
    const isHeading = ATX_HEADING.test(rest);
    if (isHeading || fence || html || THEMATIC_BREAK.test(rest)) {
      leaveUnmatched();
      if (isHeading) {
        const text = rest.replace(ATX_HEADING, '').trim().replace(/(^|[ \t]+)#+$/, '');
        blocks.push({ type: 'heading', line, text });
      } else if (fence) {
        leaf = { type: 'fence', close: new RegExp(`^${fence[0]}{${fence.length},}[ \\t]*$`) };
      } else if (html) {
        leaf = { type: 'html', line, lines: [htmlLine()], end: html.end };
        if (html.end?.test(rest)) closeLeaf();
      }
      continue;
    }

    if (leaf) {
      continueText(rest);
      continue;
    }
    leaveUnmatched();
    if (!define(rest, line)) leaf = { type: 'text', line, lines: [rest] };
  }
  closeLeaf();
  return { blocks, definitions };
}

function frontMatterLength(lines) {
  if (!/^---[ \t]*$/.test(lines[0])) return 0;
  const end = lines.findIndex((line, index) => index > 0 && /^---[ \t]*$/.test(line));
  if (end < 0 || !/^[\w"'-]+[ \t]*:/.test(lines.slice(1, end).find((line) => /^[^\s#]/.test(line)) ?? '')) return 0;
  return end + 1;
}

/** Reads the structural prefix of one line, counting tabs as columns. */
class Cursor {
  constructor(text) {
    this.text = text;
    this.column = 0;
    this.expandIndent();
  }

  get indent() {
    return this.text.length - this.text.trimStart().length;
  }

  get rest() {
    return this.text.trimStart();
  }

  get blank() {
    return this.text.trim() === '';
  }

  /** Consumes the prefix of an open container, or returns false. */
  enter(container) {
    if (container.type === 'quote') {
      if (this.indent >= 4 || !this.rest.startsWith('>')) return false;
      this.take(this.indent + 1);
      if (this.text.startsWith(' ')) this.take(1);
      return true;
    }
    if (this.blank) return true;
    if (this.indent < container.width) return false;
    this.take(container.width);
    return true;
  }

  /** Consumes a list marker and returns the width of the item's indentation. */
  takeMarker(marker) {
    const before = this.indent + marker.length;
    this.take(before);
    const spaces = this.blank || this.indent > 4 ? 1 : this.indent;
    this.take(Math.min(spaces, this.text.length));
    return before + spaces;
  }

  take(count) {
    this.text = this.text.slice(count);
    this.column += count;
    this.expandIndent();
  }

  expandIndent() {
    let expanded = '';
    let index = 0;
    for (; this.text[index] === ' ' || this.text[index] === '\t'; index++) {
      const width = this.text[index] === '\t' ? 4 - ((this.column + expanded.length) % 4) : 1;
      expanded += ' '.repeat(width);
    }
    this.text = expanded + this.text.slice(index);
  }
}
