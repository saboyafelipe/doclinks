// Reads the inline content of a block: its plain text, its links and its HTML tags.

import { decodeEntity } from './entities.js';
import { normalizeLabel } from './blocks.js';

const ESCAPE = /\\([!-/:-@[-`{-~])/y;
const AUTOLINK = /<([a-z][a-z0-9+.-]{1,31}:[^\s<>]*|[\w.!#$%&'*+/=?^`{|}~-]+@[\w.-]+)>/iy;
const COMMENT = /<!--[\s\S]*?-->/y;
const TAG = /<\/?[a-z][a-z0-9-]*(?:\s+[a-z_:][\w.:-]*(?:\s*=\s*(?:[^\s"'=<>`]+|'[^']*'|"[^"]*"))?)*\s*\/?>/iy;
const ENTITY = /&(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]*);/iy;
const LINK_TARGET =
  /\(\s*(<(?:[^<>\n\\]|\\.)*>|(?:[^\s()\\]|\\.|\((?:[^\s()\\]|\\.)*\))*)(?:\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\)))?\s*\)/y;
const LINK_LABEL = /\[((?:[^\[\]\\]|\\.)*)\]/y;
const ATTRIBUTE = /\s([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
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

/**
 * Returns the link or image whose `[` is at `index`, or null. It has the
 * `destination` as it was written, or the `definition` that holds it.
 */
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
  if (target) return { content, destination: target[1], end: close + 1 + target[0].length };
  const label = matchAt(LINK_LABEL, text, close + 1);
  const definition = definitions.get(normalizeLabel(label?.[1] || content));
  if (!definition) return null;
  return { content, definition, end: close + 1 + (label?.[0].length ?? 0) };
}

/** Returns the text a reader sees, without markup, images or HTML tags. */
export function plainText(text, definitions = new Map()) {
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

/** Returns the attributes of an HTML tag that have a value. */
export function attributes(tag) {
  return Array.from(tag.matchAll(ATTRIBUTE), ([, name, double, single, bare]) => ({
    name: name.toLowerCase(),
    value: double ?? single ?? bare,
  }));
}

/** Decodes the entities and, in Markdown, the backslash escapes of a link destination. */
function decodeDestination(raw, isMarkdown) {
  const text = isMarkdown && raw.startsWith('<') ? raw.slice(1, -1) : raw;
  return text.replace(/\\([!-/:-@[-`{-~])|&(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]*);/gi, (match, escaped) => {
    if (match.startsWith('&')) return decodeEntity(match);
    return isMarkdown ? escaped : match;
  });
}

// The HTML attributes with a link that GitHub keeps when it shows a document.
function tagDestinations(tag) {
  const element = /^<([a-z][a-z0-9-]*)/i.exec(tag)?.[1].toLowerCase();
  return attributes(tag).flatMap(({ name, value }) => {
    if ((element === 'a' && name === 'href') || (element === 'img' && name === 'src')) return [value.trim()];
    if ((element === 'img' || element === 'source') && name === 'srcset') {
      // Each candidate is a URL and an optional size: "a.png 1x, b.png 2x".
      return Array.from(value.matchAll(/[\s,]*(\S*[^\s,])(?:\s[^,]*)?/g), (match) => match[1]);
    }
    return [];
  });
}

/**
 * Returns the links and images of a block as `{ destination, line }`, in Markdown
 * and in HTML. A reference link has the line of its definition, where the
 * destination is written.
 */
export function collectLinks({ type, line, text }, definitions = new Map()) {
  return linksIn(text, line, type === 'html', definitions).map(({ destination, line }) => ({ destination, line }));
}

function linksIn(text, firstLine, isHtml, definitions) {
  const links = [];
  let line = firstLine;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    let end = index + 1;
    let match;
    if (!isHtml && char === '\\') {
      end = index + (matchAt(ESCAPE, text, index) ? 2 : 1);
    } else if (!isHtml && char === '`') {
      const span = codeSpanAt(text, index);
      end = span.end ?? index + span.ticks.length;
    } else if (char === '<') {
      if ((match = matchAt(COMMENT, text, index))) end = index + match[0].length;
      else if (isHtml && text.startsWith('<!--', index)) break;
      else if (!isHtml && (match = matchAt(AUTOLINK, text, index))) end = index + match[0].length;
      else if ((match = matchAt(TAG, text, index))) {
        end = index + match[0].length;
        for (const raw of tagDestinations(match[0])) {
          links.push({ destination: decodeDestination(raw, false), line, isAnchor: /^<a\s/i.test(match[0]) });
        }
      }
    } else if (!isHtml && (char === '[' || (char === '!' && text[index + 1] === '['))) {
      const isImage = char === '!';
      const start = isImage ? index + 1 : index;
      const link = linkAt(text, start, definitions);
      // The text of an image is only a description, so nothing in it is a link.
      const inner = link && !isImage ? linksIn(link.content, line, false, definitions) : [];
      // A link cannot hold another link: the inner one wins.
      if (link && !inner.some(({ isAnchor }) => isAnchor)) {
        const { destination, line: definedAt } = link.definition ?? link;
        links.push(
          { destination: decodeDestination(destination, true), line: definedAt ?? line, isAnchor: !isImage },
          ...inner,
        );
        end = link.end;
      }
    }
    line += text.slice(index, end).split('\n').length - 1;
    index = end;
  }
  return links;
}
