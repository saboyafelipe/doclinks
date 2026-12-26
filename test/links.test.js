// What counts as a link was read from the HTML that GitHub renders for the same
// Markdown (POST https://api.github.com/markdown/raw), not from our own output.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseBlocks } from '../src/blocks.js';
import { collectLinks } from '../src/inline.js';
import { checkFile } from '../src/links.js';

const COMMAND = fileURLToPath(new URL('../bin/doclinks.js', import.meta.url));

function linksOf(markdown) {
  const { blocks, definitions } = parseBlocks(markdown);
  return blocks
    .flatMap((block) => collectLinks(block, definitions))
    .map(({ destination, line }) => `${line} ${destination}`);
}

function checkLinks(name, cases) {
  test(name, () => {
    for (const [markdown, expected] of cases) {
      assert.deepEqual(linksOf(markdown), expected, JSON.stringify(markdown));
    }
  });
}

const root = mkdtempSync(path.join(tmpdir(), 'doclinks-'));
after(() => rmSync(root, { recursive: true, force: true }));
mkdirSync(path.join(root, '.git'));
mkdirSync(path.join(root, 'docs', 'My Folder'), { recursive: true });
for (const name of ['logo.png', 'docs/Guide.md', 'docs/a b.md', 'docs/café.md', 'docs/100%.md', 'docs/f(o).md', 'docs/My Folder/x.md']) {
  writeFileSync(path.join(root, name), '');
}

function problems(markdown, file = 'README.md') {
  const target = path.join(root, file);
  writeFileSync(target, markdown);
  return checkFile(target).map(({ line, reason }) => `${line}: ${reason}`);
}

function checkProblems(name, cases) {
  test(name, () => {
    for (const [markdown, expected, file] of cases) {
      assert.deepEqual(problems(markdown, file), expected, JSON.stringify(markdown));
    }
  });
}

checkLinks('inline links, with and without a title', [
  ['[a](one.md) and\n[b](two.md "t") [c](three.md \'t\') [d](four.md (t))', ['1 one.md', '2 two.md', '2 three.md', '2 four.md']],
  ['[c](<th ree.md>) [d](f\\(o.md) [e](x&amp;y.md) [p](p(1).md)', ['1 th ree.md', '1 f(o.md', '1 x&y.md', '1 p(1).md']],
  ['[e]() [f](#) [g](<>)', ['1 ', '1 #', '1 ']],
  ['[bad](a b.md)', []],
  ['text\n\n## [h](head.md)\n\n- item\n  [l](list.md)\n\n> [q](quote.md)', ['3 head.md', '6 list.md', '8 quote.md']],
  ['| a |\n|---|\n| [t](cell.md) |', ['3 cell.md']],
]);

checkLinks('images', [
  ['![b](two.png "u")', ['1 two.png']],
  ['[![i](in.png)](out.md)', ['1 out.md', '1 in.png']],
  ['![alt [q](alt.md)](img.png)', ['1 img.png']],
  ['[x [y](inner.md) z](outer.md)', ['1 inner.md']],
]);

checkLinks('reference links have the line of the definition', [
  ['[r1][r] [r][] [R]\n\n[r]: ref.md "title"', ['3 ref.md', '3 ref.md', '3 ref.md']],
  ['![i][r]\n\n[r]: <a b.png>\n[r]: second.png', ['3 a b.png']],
  ['[text][multi]\n\n[multi]:\n  next.md', ['3 next.md']],
  ['[no][nope] [bad]\n\n[bad]: is not a definition', []],
  ['[unused]: unused.md', []],
]);

checkLinks('footnotes', [
  ['note[^1]\n\n[^1]: See [foot](foot.md).\n\n    Second [foot2](foot2.md).', ['3 foot.md', '5 foot2.md']],
  ['note[^1]\n\n[^1]: word', []],
]);

checkLinks('HTML links', [
  ['<img src="h&amp;i.png"> <a href=bare.md>b</a> <a class="x"\n href=\'yes.md\'>x</a>', ['1 h&i.png', '1 bare.md', '1 yes.md']],
  ['<div>\n[inhtml](no.md) <a href="yes.md">x</a>\n</div>', ['2 yes.md']],
  [
    '<picture>\n<source srcset="dark.png 1x, dark2.png 2x">\n<img src="light.png">\n</picture>',
    ['2 dark.png', '2 dark2.png', '3 light.png'],
  ],
  ['[<img src="in.png">](out.md)', ['1 out.md', '1 in.png']],
  ['<div title="href=\'x\'" href="y"></div>', []],
]);

checkLinks('code and comments hold no links', [
  ['`[code](code.md)` ``[a](b) ` `` `<a href="z">`', []],
  ['```\n[a](b.md)\n```\n\n    [a](b.md)', []],
  ['x <!-- [com](com.md) --> [y](y.md)', ['1 y.md']],
  ['<!--\n[c1](c1.md)\n\n<a href="c2.md">\n-->\n\n[y](y.md)', ['7 y.md']],
  ['<!-- never closed\n<a href="c.md">', []],
  ['\\[esc](esc.md) \\<a href="e.md">', []],
]);

checkProblems('files that exist and files that do not', [
  ['[a](docs/Guide.md) ![l](./logo.png) [d](docs) [d](docs/) [r](/docs/Guide.md)', []],
  ['ok\n[a](docs/nope.md "t")\n![b](nope.png)', ['2: file not found: docs/nope.md', '3: file not found: nope.png']],
  ['<img src="nope.png">', ['1: file not found: nope.png']],
  ['[a](/nope.md)', ['1: file not found: /nope.md']],
  ['[r] [again][r]\n\n[r]: nope.md', ['3: file not found: nope.md']],
  ['[a](../logo.png) [b](Guide.md) [c](nope/../Guide.md)', [], 'docs/page.md'],
]);

checkProblems('percent-encoded paths', [
  ['[a](docs/a%20b.md) [b](docs/caf%C3%A9.md) [c](docs/My%20Folder/x.md) [d](docs/f%28o%29.md)', []],
  ['[a](docs/100%.md) [b](docs/100%25.md)', []],
  ['[a](docs/a%20c.md)', ['1: file not found: docs/a c.md']],
]);

checkProblems('letter case of paths matters on every system', [
  ['[a](docs/guide.md)', ['1: file not found: docs/guide.md (letter case differs from Guide.md)']],
  ['[a](Docs/Guide.md)', ['1: file not found: Docs/Guide.md (letter case differs from docs)']],
]);

checkProblems('anchors of the same file', [
  ['# One Two\n\n[a](#one-two) [b](#One-Two) [c](#) [d](#top) [e](README.md#one-two)', []],
  ['# Café\n\n[a](#caf%C3%A9) [b](#café) [c](#user-content-café)', []],
  ['<a name="Mark"></a>\n\n[a](#mark)', []],
  ['# One\n\n[a](#two)\n[b](README.md#three)', ['3: anchor not found: #two', '4: anchor not found: README.md#three']],
  ['[a](README.md?plain=1#L10)', []],
]);

checkProblems('what this check leaves alone', [
  ['[a](https://x.y/z) [b](mailto:a@b.c) [c](//x.y/z) <https://x.y> ![d](data:image/png;base64,AA)', []],
  ['[a](logo.png#x) [b](docs/Guide.md?raw=true) [c](docs/Guide.md?plain=1#L3)', []],
  ['[a](../../issues) [b](../../actions/workflows/ci.yml/badge.svg)', []],
  ['[a](../doclinks-nope.md)', ['1: file not found: ../doclinks-nope.md']],
]);

test('the command prints file:line: reason and sets the exit code', () => {
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [COMMAND, ...args], { cwd: root, encoding: 'utf8' });
    return { status, stdout, stderr };
  };
  writeFileSync(path.join(root, 'good.md'), '# A\n\n[a](#a)\n');
  writeFileSync(path.join(root, 'bad.md'), '# A\r\n\r\n[a](#b)\r\n[c](nope.md)\r\n');
  assert.deepEqual(run('good.md'), { status: 0, stdout: '', stderr: '' });
  assert.deepEqual(run('bad.md'), {
    status: 1,
    stdout: 'bad.md:3: anchor not found: #b\nbad.md:4: file not found: nope.md\n',
    stderr: '',
  });
  for (const args of [['good.md', 'bad.md'], ['--nope'], ['missing.md']]) {
    const { status, stdout, stderr } = run(...args);
    assert.equal(status, 2, args.join(' '));
    assert.equal(stdout, '');
    assert.notEqual(stderr, '');
  }
});
