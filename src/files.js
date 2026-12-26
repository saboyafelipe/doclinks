// Finds the Markdown files of a folder.

import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import path from 'node:path';

const MARKDOWN = /\.(?:md|markdown|mdown|mdwn|mkd|mkdn|mkdown)$/i;

export function isMarkdown(file) {
  return MARKDOWN.test(file);
}

/** Returns `folder` or the closest folder above it that holds a git repository, or null. */
export function findRepository(folder) {
  for (let current = path.resolve(folder); ; current = path.dirname(current)) {
    if (existsSync(path.join(current, '.git'))) return current;
    if (current === path.dirname(current)) return null;
  }
}

/**
 * Returns the paths, relative to `folder`, of the Markdown files under it, sorted.
 * Leaves out `.git`, `node_modules`, files ignored by git and symbolic links, whose
 * targets are checked where they really are.
 */
export function listMarkdownFiles(folder) {
  const files = findRepository(folder) ? listWithGit(folder) : walk(folder);
  return files
    .filter((file) => isMarkdown(file) && !file.split(path.sep).includes('node_modules'))
    .filter((file) => lstatSync(path.join(folder, file), { throwIfNoEntry: false })?.isFile())
    .sort();
}

function walk(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return [entry.name];
    if (entry.name === 'node_modules') return [];
    const child = path.join(folder, entry.name);
    const files = existsSync(path.join(child, '.git')) ? listWithGit(child) : walk(child);
    return files.map((file) => path.join(entry.name, file));
  });
}

function listWithGit(folder) {
  // A git hook sets these for its own repository, relative to another folder.
  const { GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, ...env } = process.env;
  const args = ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const { error, status, stdout, stderr } = spawnSync('git', args, {
    cwd: folder,
    env,
    encoding: 'utf8',
    maxBuffer: Infinity,
  });
  // Without git the ignored files are unknown, and checking them would give false reports.
  if (error || status !== 0) {
    const reason = error ? error.message : stderr.trim();
    throw Object.assign(new Error(`git cannot list the files: ${reason}`), { code: 'GIT_FAILED' });
  }
  // During a merge, git lists a file once for each side.
  return [...new Set(stdout.split('\0'))].filter(Boolean).map((file) => path.normalize(file));
}
