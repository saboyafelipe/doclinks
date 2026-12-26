// Reads the inline content of a block: its plain text and its HTML tags.

import { decodeEntity } from './entities.js';
import { normalizeLabel } from './blocks.js';

const ESCAPE = /\\([!-/:-@[-`{-~])/y;
const AUTOLINK = /<([a-z][a-z0-9+.-]{1,31}:[^\s<>]*|[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+)>/iy;
const COMMENT = /<!--[\s\S]*?-->/y;
const TAG = /<\/?[a-z][a-z0-9-]*(?:\s+[a-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>/iy;
const ENTITY = /&(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]*);/iy;
const LINK_TARGET =
  /\(\s*(?:<(?:[^<>\n\\]|\\.)*>|(?:[^\s()\\]|\\.|\((?:[^\s()\\]|\\.)*\))*)(?:\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?\s*\)/y;
const LINK_LABEL = /\[((?:[^\[\]\\]|\\.)*)\]/y;
const PUNCTUATION = /[\p{P}\p{S}]/u;

function matchAt(pattern, text, index) {
  pattern.lastIndex = index;
  return pattern.exec(text);
}

/** Returns the code span that opens at `index`, or null. */
function codeSpanAt(text, index) {
  const ticks = /^`+/.exec(text.slice(index))[0];
  const close = new RegExp(`(?<!\`)${ticks}(?!\`)`, 'g');
  close.lastIndex = index + ticks.length;
  const match = close.exec(text);
  if (!match) return { ticks, end: null };
  let content = text.slice(index + ticks.length, match.index).replace(/\n/g, ' ');
  if (/^ .* $/.test(content) && content.trim()) content = content.slice(1, -1);
  return { ticks, content, end: match.index + ticks.length };
}

/** Returns the link or image whose `[` is at `index`, or null. */
function linkAt(text, index, definitions) {
  let depth = 0;
  let close = index;
  for (; close < text.length; close++) {
    const char = text[close];
    if (char === '\\') close++;
    else if (char === '`') {
      const span = codeSpanAt(text, close);
      close = (span.end ?? close + span.ticks.length) - 1;
    } else if (char === '[') depth++;
    else if (char === ']' && --depth === 0) break;
  }
  if (close >= text.length) return null;

  const content = text.slice(index + 1, close);
  const target = matchAt(LINK_TARGET, text, close + 1);
  if (target) return { content, end: close + 1 + target[0].length };
  const label = matchAt(LINK_LABEL, text, close + 1);
  if (label && definitions.has(normalizeLabel(label[1] || content))) {
    return { content, end: close + 1 + label[0].length };
  }
  if (!label && definitions.has(normalizeLabel(content))) return { content, end: close + 1 };
  return null;
}

/** Returns the text a reader sees, without markup, images or HTML tags. */
export function plainText(text, definitions = new Set()) {
  const parts = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    let match;
    if (char === '\\' && (match = matchAt(ESCAPE, text, index))) {
      parts.push(match[1]);
      index += 2;
    } else if (char === '`') {
      const span = codeSpanAt(text, index);
      parts.push(span.end ? span.content : span.ticks);
      index = span.end ?? index + span.ticks.length;
    } else if (char === '<' && (match = matchAt(AUTOLINK, text, index))) {
      parts.push(match[1]);
      index += match[0].length;
    } else if (char === '<' && (match = matchAt(COMMENT, text, index) ?? matchAt(TAG, text, index))) {
      index += match[0].length;
    } else if (char === '&' && (match = matchAt(ENTITY, text, index))) {
      parts.push(decodeEntity(match[0]));
      index += match[0].length;
    } else if (char === '!' && text[index + 1] === '[' && (match = linkAt(text, index + 1, definitions))) {
      index = match.end;
    } else if (char === '[' && (match = linkAt(text, index, definitions))) {
      parts.push(plainText(match.content, definitions));
      index = match.end;
    } else if (char === '_') {
      const run = underscoresAt(text, index);
      parts.push(run);
      index += run.length;
    } else {
      parts.push(char);
      index++;
    }
  }
  removeEmphasis(parts.filter((part) => typeof part === 'object'));
  return parts.map((part) => (typeof part === 'object' ? '_'.repeat(part.left) : part)).join('');
}

// Only underscores need the emphasis rules: the other markers never reach an anchor.
function underscoresAt(text, index) {
  const length = /^_+/.exec(text.slice(index))[0].length;
  const before = [...text.slice(0, index)].at(-1) ?? ' ';
  const after = String.fromCodePoint(text.codePointAt(index + length) ?? 32);
  const opensWord =
    !/\s/.test(after) && (!PUNCTUATION.test(after) || /\s/.test(before) || PUNCTUATION.test(before));
  const closesWord =
    !/\s/.test(before) && (!PUNCTUATION.test(before) || /\s/.test(after) || PUNCTUATION.test(after));
  return {
    length,
    left: length,
    opens: opensWord && (!closesWord || PUNCTUATION.test(before)),
    closes: closesWord && (!opensWord || PUNCTUATION.test(after)),
  };
}

function removeEmphasis(runs) {
  const openers = [];
  for (const run of runs) {
    while (run.closes && run.left > 0) {
      const position = openers.findLastIndex((opener) => {
        const ruleOfThree =
          (opener.closes || run.opens) &&
          (opener.length + run.length) % 3 === 0 &&
          (opener.length % 3 !== 0 || run.length % 3 !== 0);
        return !ruleOfThree;
      });
      if (position < 0) break;
      const opener = openers[position];
      const used = opener.left >= 2 && run.left >= 2 ? 2 : 1;
      opener.left -= used;
      run.left -= used;
      openers.length = opener.left > 0 ? position + 1 : position;
    }
    if (run.opens && run.left > 0) openers.push(run);
  }
}

/** Returns the HTML tags of a block, skipping comments and, outside HTML blocks, code. */
export function htmlTags({ type, text }) {
  const tags = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    let match = null;
    if (type !== 'html' && char === '\\') match = matchAt(ESCAPE, text, index);
    else if (type !== 'html' && char === '`') {
      const span = codeSpanAt(text, index);
      index = span.end ?? index + span.ticks.length;
      continue;
    } else if (char === '<') {
      match = matchAt(COMMENT, text, index);
      if (!match && (match = matchAt(TAG, text, index))) tags.push(match[0]);
    }
    index += match ? match[0].length : 1;
  }
  return tags;
}
