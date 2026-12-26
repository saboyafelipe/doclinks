// Runs the command over small repositories built in temporary folders.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const COMMAND = fileURLToPath(new URL('../bin/doclinks.js', import.meta.url));
const temporary = mkdtempSync(path.join(tmpdir(), 'doclinks-'));
after(() => rmSync(temporary, { recursive: true, force: true }));

function git(cwd, ...args) {
  const { status, stderr } = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(status, 0, stderr);
}

function createFolder(files) {
  const root = mkdtempSync(path.join(temporary, 'fixture-'));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  return root;
}

function createRepository(files) {
  const root = createFolder(files);
  git(root, 'init', '--quiet');
  git(root, 'add', '.');
  return root;
}

function run(cwd, args = [], env = process.env) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [COMMAND, ...args], { cwd, env, encoding: 'utf8' });
  const lines = stdout.split('\n').filter(Boolean).map((line) => line.replaceAll('\\', '/'));
  return { status, lines, stderr };
}

function assertBroken(result, lines) {
  assert.deepEqual(result, { status: lines.length ? 1 : 0, lines, stderr: '' });
}

test('a good repository prints nothing and exits with 0', () => {
  const root = createRepository({
    'README.md':
      '# Home\n\n[a](docs/guide.md#set-up) [b](docs/guide.md#Set-Up) [c](docs#index) [d](docs/#index) [e](src/a.js#L1)\n',
    'docs/README.md': '# Index\n\n[a](../README.md#home) [b](/README.md#home) [c](../#home) [d](.#index)\n',
    'docs/guide.md': '## Set up\n\n<a id="Mark"></a>\n\n[a](guide.md#mark) [b](../src#no-readme-here)\n',
    'src/a.js': '',
  });
  assertBroken(run(root), []);
  assertBroken(run(root, ['.']), []);
  assertBroken(run(temporary, [root]), []);
});

test('each kind of broken link is reported with its file and line', () => {
  const root = createRepository({
    'README.md': [
      '# Home',
      '[file](nope.md)',
      '![image](nope.png)',
      '[own anchor](#nope)',
      '[other anchor](docs/guide.md#nope)',
      '[folder anchor](docs#nope)',
      '[letter case](docs/Guide.md#set-up)',
      '[reference][r]',
      '<a href="docs/nope.md">html</a>',
      '',
      '[r]: docs/guide.md#gone',
    ].join('\n'),
    'docs/README.md': '# Index\n',
    'docs/guide.md': '## Set up\n\n[root](/guide.md)\n',
    'docs/more.markdown': '[a](guide.md#missing)\n',
  });
  assertBroken(run(root), [
    'README.md:2: file not found: nope.md',
    'README.md:3: file not found: nope.png',
    'README.md:4: anchor not found: #nope',
    'README.md:5: anchor not found: docs/guide.md#nope',
    'README.md:6: anchor not found: docs#nope',
    'README.md:7: file not found: docs/Guide.md (letter case differs from guide.md)',
    'README.md:9: file not found: docs/nope.md',
    'README.md:11: anchor not found: docs/guide.md#gone',
    'docs/guide.md:3: file not found: /guide.md',
    'docs/more.markdown:1: anchor not found: guide.md#missing',
  ]);
});

test('ignored files and node_modules are skipped, untracked files are not', () => {
  const root = createRepository({
    '.gitignore': 'build/\n*.tmp.md\n',
    'README.md': '# Home\n',
    'build/a.md': '[a](nope.md)',
    'a.tmp.md': '[a](nope.md)',
  });
  mkdirSync(path.join(root, 'node_modules', 'x'), { recursive: true });
  writeFileSync(path.join(root, 'node_modules', 'x', 'README.md'), '[a](nope.md)');
  writeFileSync(path.join(root, 'new café.md'), '[a](nope.md)');
  assertBroken(run(root), ['new café.md:1: file not found: nope.md']);
  git(root, 'add', '--force', 'node_modules');
  assertBroken(run(root), ['new café.md:1: file not found: nope.md']);
});

test('a tracked file that was deleted is not read, and links to it are broken', () => {
  const root = createRepository({ 'README.md': '[a](old.md#x)', 'old.md': '# X' });
  rmSync(path.join(root, 'old.md'));
  assertBroken(run(root), ['README.md:1: file not found: old.md']);
});

test('a folder that is not a git repository', () => {
  const root = createFolder({
    'README.md': '[a](sub/a.md#nope)',
    'sub/a.md': '# A\n\n[a](/README.md) [b](/a.md)',
    'node_modules/x/README.md': '[a](nope.md)',
    'sub/node_modules/x/README.md': '[a](nope.md)',
    'repo/.gitignore': 'ignored.md\n',
    'repo/ignored.md': '[a](nope.md)',
    'repo/seen.md': '[a](nope.md)',
  });
  git(path.join(root, 'repo'), 'init', '--quiet');
  assertBroken(run(root), [
    'README.md:1: anchor not found: sub/a.md#nope',
    'repo/seen.md:1: file not found: nope.md',
    'sub/a.md:3: file not found: /a.md',
  ]);
});

test('a folder inside a repository is the root of its links', () => {
  const root = createRepository({
    'README.md': '[not checked](nope.md)',
    'docs/a.md':
      '# A\n\n[a](/b.md#b) [b](../README.md) [c](../../../issues)\n[d](/docs/b.md)\n[e](../../nope.md)',
    'docs/b.md': '# B',
  });
  assertBroken(run(root, ['docs']), [
    'docs/a.md:4: file not found: /docs/b.md',
    'docs/a.md:5: file not found: ../../nope.md',
  ]);
});

test('variables that a git hook sets do not change what is checked', () => {
  const root = createRepository({ 'docs/a.md': '[a](nope.md)' });
  const env = { ...process.env, GIT_DIR: '.git', GIT_INDEX_FILE: '.git/index' };
  assertBroken(run(root, ['docs'], env), ['docs/a.md:1: file not found: nope.md']);
});

test('a symbolic link is not checked again', { skip: process.platform === 'win32' }, () => {
  const root = createRepository({
    'docs/a.md': '# A\n\n[b](b.md)',
    'docs/b.md': '[a](../a.md#a) [b](../a.md#b)',
  });
  symlinkSync('docs/a.md', path.join(root, 'a.md'));
  symlinkSync('docs', path.join(root, 'copy'));
  assertBroken(run(root), ['docs/b.md:1: anchor not found: ../a.md#b']);
});

test('a folder without Markdown files is good, with a notice', () => {
  const { status, lines, stderr } = run(createFolder({ 'a.txt': '' }));
  assert.deepEqual({ status, lines }, { status: 0, lines: [] });
  assert.match(stderr, /no Markdown files to check/);
});

test('wrong usage exits with 2 and explains itself', () => {
  const root = createRepository({ 'README.md': '[a](nope.md)' });
  const damaged = createFolder({ '.git/x': '', 'README.md': '' });
  for (const [cwd, args, message] of [
    [root, ['.', '.'], /Usage/],
    [root, ['--nope'], /Usage/],
    [root, ['missing'], /missing/],
    [damaged, [], /git cannot list the files/],
  ]) {
    const { status, lines, stderr } = run(cwd, args);
    assert.deepEqual({ status, lines }, { status: 2, lines: [] }, args.join(' '));
    assert.match(stderr, message);
  }
});
