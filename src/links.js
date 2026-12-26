// Finds the broken relative links and heading anchors of a Markdown file.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { collectAnchors } from './anchors.js';
import { parseBlocks } from './blocks.js';
import { collectLinks } from './inline.js';

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/** Returns the closest folder above `file` that holds a git repository, or the folder of the file. */
export function findRoot(file) {
  const start = path.dirname(path.resolve(file));
  for (let folder = start; ; folder = path.dirname(folder)) {
    if (existsSync(path.join(folder, '.git'))) return folder;
    if (folder === path.dirname(folder)) return start;
  }
}

/**
 * Checks one Markdown file and returns its broken links as `{ line, reason }`, in
 * the order of their lines. `root` is the folder where links that start with `/` begin.
 */
export function checkFile(file, { root = findRoot(file) } = {}) {
  const absolute = path.resolve(file);
  const markdown = readFileSync(absolute, 'utf8');
  const { blocks, definitions } = parseBlocks(markdown);
  const broken = new Map();
  let anchors;

  for (const block of blocks) {
    for (const { destination, line } of collectLinks(block, definitions)) {
      if (EXTERNAL.test(destination)) continue;
      const { pathname, query, fragment } = splitDestination(destination);
      let reason = null;
      let target = absolute;
      if (pathname) {
        const base = pathname.startsWith('/') ? root : path.dirname(absolute);
        target = path.join(base, pathname);
        reason = findPathProblem(base, pathname, root);
      }
      // With a query the page can be another view of the file, as in ?plain=1#L10.
      if (!reason && target === absolute && !query && fragment) {
        anchors ??= collectAnchors(markdown);
        if (!hasAnchor(anchors, fragment)) reason = `anchor not found: #${fragment}`;
      }
      // A definition used many times is one broken link.
      if (reason) broken.set(`${line}: ${reason}`, { line, reason });
    }
  }
  return [...broken.values()].sort((a, b) => a.line - b.line);
}

function splitDestination(destination) {
  const [, pathname, query, fragment] = /^([^?#]*)(\?[^#]*)?(?:#(.*))?$/s.exec(destination);
  return { pathname: decodePercent(pathname), query, fragment: decodePercent(fragment ?? '') };
}

function decodePercent(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function hasAnchor(anchors, fragment) {
  const name = fragment.toLowerCase();
  // Browsers go to the start of the page for #top. GitHub adds the prefix to every anchor.
  return name === 'top' || anchors.has(name) || anchors.has(name.replace(/^user-content-/, ''));
}

/** Returns why `pathname` leads nowhere from the folder `base`, or null when it exists. */
function findPathProblem(base, pathname, root) {
  // Folder by folder, because a case-insensitive disk accepts names that GitHub does not.
  let folder = base;
  for (const name of path.posix.normalize(pathname).split('/')) {
    if (name === '' || name === '.') continue;
    if (name === '..') {
      folder = path.dirname(folder);
      continue;
    }
    const names = listFolder(folder);
    if (!names.includes(name)) {
      // From two levels above the root, the link is a page of the site: ../../issues.
      const fromRoot = path.relative(root, path.join(base, pathname)).split(path.sep);
      if (fromRoot[0] === '..' && fromRoot[1] === '..') return null;
      const similar = names.find((other) => other.toLowerCase() === name.toLowerCase());
      return `file not found: ${pathname}${similar ? ` (letter case differs from ${similar})` : ''}`;
    }
    folder = path.join(folder, name);
  }
  return null;
}

function listFolder(folder) {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}
