#!/usr/bin/env node

import { checkFile } from '../src/links.js';

const args = process.argv.slice(2);

if (args.length !== 1 || args[0].startsWith('-')) {
  console.error('Usage: doclinks FILE');
  process.exitCode = 2;
} else {
  const [file] = args;
  try {
    const broken = checkFile(file);
    for (const { line, reason } of broken) console.log(`${file}:${line}: ${reason}`);
    process.exitCode = broken.length ? 1 : 0;
  } catch (error) {
    if (!error.code) throw error;
    console.error(`doclinks: cannot read ${file}: ${error.message}`);
    process.exitCode = 2;
  }
}
