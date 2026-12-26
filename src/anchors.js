// The anchors that GitHub gives to a Markdown document.

import { parseBlocks } from './blocks.js';
import { htmlTags, plainText } from './inline.js';

const RAW_HEADING = /<h([1-6])(?:\s[^>]*)?>([\s\S]*?)<\/h\1\s*>/gi;
const NOT_IN_ANCHOR = /[^\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\p{Join_Control}\- ]/gu;

/** Turns the plain text of a heading into its anchor, before repeats are numbered. */
export function slugify(text) {
  // Letter by letter, because GitHub does not use the final form of sigma.
  const lower = Array.from(text, (char) => char.toLowerCase()).join('');
  return lower.replace(NOT_IN_ANCHOR, '').replaceAll(' ', '-');
}

/**
 * Returns the set of anchors that a link to this document can point to, all in
 * lower case. GitHub ignores letter case in a fragment, so lower it before a lookup.
 */
export function collectAnchors(markdown) {
  const { blocks, definitions } = parseBlocks(markdown);
  const anchors = new Set();
  const repeats = new Map();

  const addHeading = (text) => {
    const slug = slugify(text);
    let anchor = slug;
    while (repeats.has(anchor)) {
      repeats.set(slug, repeats.get(slug) + 1);
      anchor = `${slug}-${repeats.get(slug)}`;
    }
    repeats.set(anchor, 0);
    if (anchor) anchors.add(anchor);
  };

  for (const block of blocks) {
    if (block.type === 'heading') {
      if (block.text) addHeading(plainText(block.text, definitions));
    } else {
      const visible = block.text.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
      for (const [, , content] of visible.matchAll(RAW_HEADING)) addHeading(plainText(content, definitions));
    }
    for (const tag of htmlTags(block)) {
      const isAnchor = /^<a\s/i.test(tag);
      for (const [, name, double, single, bare] of tag.matchAll(
        /\s([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g,
      )) {
        const value = double ?? single ?? bare;
        const attribute = name.toLowerCase();
        if (value && (attribute === 'id' || (attribute === 'name' && isAnchor))) anchors.add(value.toLowerCase());
      }
    }
  }
  return anchors;
}
