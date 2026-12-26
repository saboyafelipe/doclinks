// Packs the project, installs the result in a temporary folder and runs the command from there.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const PROJECT = fileURLToPath(new URL('..', import.meta.url));
const WINDOWS = process.platform === 'win32';
const temporary = mkdtempSync(path.join(tmpdir(), 'doclinks-'));
after(() => rmSync(temporary, { recursive: true, force: true }));

const project = path.join(temporary, 'project');
let packed;

function run(command, args, cwd) {
  // On Windows, npm and the installed command are .cmd files, which only a shell can run.
  const options = { cwd, encoding: 'utf8', shell: WINDOWS };
  const { error, status, stdout, stderr } = spawnSync(command, args, options);
  if (error) throw error;
  return { status, stdout, stderr };
}

function npm(cwd, ...args) {
  // An own cache and no network: the package has no dependencies to download.
  const { status, stdout, stderr } = run('npm', [...args, '--offline', '--cache', path.join(temporary, 'cache')], cwd);
  assert.equal(status, 0, stderr);
  return stdout;
}

before(() => {
  mkdirSync(project);
  writeFileSync(path.join(project, 'package.json'), '{ "private": true }');
  npm(PROJECT, 'pack', '--pack-destination', temporary);
  const { name, version } = JSON.parse(readFileSync(path.join(PROJECT, 'package.json'), 'utf8'));
  packed = path.join(temporary, `${name}-${version}.tgz`);
  npm(project, 'install', '--no-audit', '--no-fund', packed);
});

function doclinks(...args) {
  const { status, stdout, stderr } = run(path.join(project, 'node_modules', '.bin', 'doclinks'), args, project);
  return { status, lines: stdout.split(/\r?\n/).filter(Boolean), stderr };
}

test('the installed command reports broken links', () => {
  writeFileSync(path.join(project, 'README.md'), '# Home\n\n[a](#home)\n[b](nope.md)\n');
  assert.deepEqual(doclinks(), { status: 1, lines: ['README.md:4: file not found: nope.md'], stderr: '' });
});

test('the installed command accepts good links and refuses wrong usage', () => {
  writeFileSync(path.join(project, 'README.md'), '# Home\n\n[a](#home)\n');
  assert.deepEqual(doclinks(), { status: 0, lines: [], stderr: '' });
  assert.equal(doclinks('--nope').status, 2);
});

test('the package holds the command, its source, the README and the license, and no dependencies', () => {
  const installed = path.join(project, 'node_modules', 'doclinks');
  const { files } = JSON.parse(npm(project, 'query', '#doclinks'))[0];
  assert.deepEqual(files, ['bin', 'src']);
  assert.match(readFileSync(path.join(installed, 'README.md'), 'utf8'), /^# doclinks/);
  assert.match(readFileSync(path.join(installed, 'LICENSE'), 'utf8'), /^MIT License/);
  for (const left of ['test', 'baliza', '.github']) {
    assert.throws(() => readFileSync(path.join(installed, left)), { code: 'ENOENT' }, left);
  }
  const { packages } = JSON.parse(readFileSync(path.join(project, 'package-lock.json'), 'utf8'));
  assert.deepEqual(Object.keys(packages), ['', 'node_modules/doclinks']);
});
