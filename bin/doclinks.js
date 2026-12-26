#!/usr/bin/env node

import { statSync } from 'node:fs';
import path from 'node:path';
import { checkFile, checkFolder } from '../src/links.js';

const args = process.argv.slice(2);

if (args.length > 1 || args[0] === '' || args[0]?.startsWith('-')) {
  console.error('Usage: doclinks [DIR | FILE]');
  process.exitCode = 2;
} else {
  const [target = '.'] = args;
  try {
    const broken = check(target);
    for (const { file, line, reason } of broken) console.log(`${file}:${line}: ${reason}`);
    process.exitCode = broken.length ? 1 : 0;
  } catch (error) {
    if (!error.code) throw error;
    console.error(`doclinks: cannot check ${target}: ${error.message}`);
    process.exitCode = 2;
  }
}

function check(target) {
  if (!statSync(target).isDirectory()) {
    return checkFile(target).map((problem) => ({ file: target, ...problem }));
  }
  const { broken, fileCount } = checkFolder(target);
  if (fileCount === 0) console.error(`doclinks: no Markdown files to check in ${target}`);
  return broken.map((problem) => ({ ...problem, file: path.join(target, problem.file) }));
}
