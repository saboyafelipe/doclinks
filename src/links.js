// Finds the broken relative links and heading anchors of a Markdown file.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { collectAnchors } from './anchors.js';
import { parseBlocks } from './blocks.js';
import { findRepository, isMarkdown, listMarkdownFiles } from './files.js';
import { collectLinks } from './inline.js';

const EXTERNAL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * Checks every Markdown file under `folder`. Returns the number of files and the broken
 * links as `{ file, line, reason }`, with `file` relative to the folder.
 */
export function checkFolder(folder) {
  const root = path.resolve(folder);
  const disk = createDisk();
  const files = listMarkdownFiles(root);
  const broken = files.flatMap((file) =>
    checkFile(path.join(root, file), { root, disk }).map((problem) => ({ file, ...problem })),
  );
  return { broken, fileCount: files.length };
}

/**
 * Checks one Markdown file and returns its broken links as `{ line, reason }`, in the
 * order of their lines. `root` is the folder where links that start with `/` begin: by
 * default the repository of the file, or the folder of the file when it is in none.
 */
export function checkFile(file, { root, disk = createDisk() } = {}) {
  const absolute = path.resolve(file);
  const folder = path.dirname(absolute);
  const repository = findRepository(folder) ?? root ?? folder;
  root ??= repository;
  const markdown = readFileSync(absolute, 'utf8');
  const { blocks, definitions } = parseBlocks(markdown);
  const broken = new Map();
  let ownAnchors;

  for (const block of blocks) {
    for (const { destination, line } of collectLinks(block, definitions)) {
      if (EXTERNAL.test(destination)) continue;
      const { pathname, query, fragment } = splitDestination(destination);
      let reason = null;
      let target = absolute;
      if (pathname) {
        const base = pathname.startsWith('/') ? root : folder;
        target = path.join(base, pathname);
        reason = findPathProblem(base, pathname, repository, disk);
      }
      // With a query the page can be another view of the file, as in ?plain=1#L10.
      if (!reason && !query && fragment) {
        const anchors = target === absolute ? (ownAnchors ??= collectAnchors(markdown)) : disk.anchorsOf(target);
        if (anchors && !hasAnchor(anchors, fragment)) reason = `anchor not found: ${pathname}#${fragment}`;
      }
      // A definition used many times is one broken link.
      if (reason) broken.set(`${line}: ${reason}`, { line, reason });
    }
  }
  return [...broken.values()].sort((a, b) => a.line - b.line);
}

/** Reads each folder and the anchors of each file once, however many links lead to them. */
function createDisk() {
  const once = (read) => {
    const results = new Map();
    return (key) => {
      if (!results.has(key)) results.set(key, read(key));
      return results.get(key);
    };
  };
  return { namesIn: once(listFolder), anchorsOf: once(readAnchors) };
}

/** Returns the anchors of the page that shows `target`, or null when they are not known. */
function readAnchors(target) {
  let file = target;
  if (statSync(target, { throwIfNoEntry: false })?.isDirectory()) {
    // The page of a folder shows its README.
    const readme = listFolder(target).find((name) => /^readme\./i.test(name) && isMarkdown(name));
    if (!readme) return null;
    file = path.join(target, readme);
  }
  if (!isMarkdown(file) || !statSync(file, { throwIfNoEntry: false })?.isFile()) return null;
  return collectAnchors(readFileSync(file, 'utf8'));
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
function findPathProblem(base, pathname, repository, disk) {
  // Folder by folder, because a case-insensitive disk accepts names that GitHub does not.
  let folder = base;
  for (const name of path.posix.normalize(pathname).split('/')) {
    if (name === '' || name === '.') continue;
    if (name === '..') {
      folder = path.dirname(folder);
      continue;
    }
    const names = disk.namesIn(folder);
    if (!names.includes(name)) {
      // From two levels above the repository, the link is a page of the site: ../../issues.
      const [first, second] = path.relative(repository, path.join(base, pathname)).split(path.sep);
      if (first === '..' && second === '..') return null;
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
