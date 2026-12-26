// The expected anchors were read from the HTML that GitHub renders for the same
// Markdown (POST https://api.github.com/markdown/raw), not from our own output.
// Explicit anchors are in lower case, as in the pages of github.com and in the "gfm"
// mode of https://api.github.com/markdown; the raw endpoint keeps their case.
// The raw endpoint does not handle front matter; those cases follow how GitHub shows
// files such as docs/_docs/front-matter.md of jekyll/jekyll.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collectAnchors } from '../src/anchors.js';

function check(name, cases) {
  test(name, () => {
    for (const [markdown, expected] of cases) {
      assert.deepEqual([...collectAnchors(markdown)], expected, JSON.stringify(markdown));
    }
  });
}

check('punctuation is removed and each space becomes a hyphen', [
  ['# Hello, World! (v1.2)', ['hello-world-v12']],
  ['## a - b -- c — d', ['a---b----c--d']],
  ['##  Two  spaces', ['two--spaces']],
  ['## 100% C++ / C# "q" \'a\' ’b’', ['100-c--c-q-a-b']],
  ["## 'Quote' (parens) [brackets] {braces} a.b", ['quote-parens-brackets-braces-ab']],
  ['## Escaped \\*stars\\* and \\_under\\_', ['escaped-stars-and-_under_']],
  ['## @github and #1', ['github-and-1']],
  ['## Math $x_1$ end', ['math-x_1-end']],
]);

check('inline code keeps its text', [
  ['## The `--flag_name` option', ['the---flag_name-option']],
  ['## ``code ` tick`` and `<T>`', ['code--tick-and-t']],
]);

check('links keep their text and images leave nothing', [
  ['## See [the docs](https://example.com/a_b) now', ['see-the-docs-now']],
  [
    '## [ref link][r] and [r] and [undefined] and [undefined][nope]\n\n[r]: https://example.com',
    ['ref-link-and-r-and-undefined-and-undefinednope'],
  ],
  [
    '## <https://example.com/x> and https://example.com/y_z',
    ['httpsexamplecomx-and-httpsexamplecomy_z'],
  ],
  ['## ![alt text](x.png) image', ['-image']],
  ['## ![alt][r] x\n\n[r]: https://example.com', ['-x']],
  ['## [![img](a.png)](b) Badge', ['-badge']],
]);

check('emphasis markers are removed, other underscores stay', [
  ['## snake_case and _emphasis_ and **bold**', ['snake_case-and-emphasis-and-bold']],
  [
    '## ~~struck~~ and *a_b* and __init__ and `__init__`',
    ['struck-and-a_b-and-init-and-__init__'],
  ],
  ['## 2 * 3 * 4 and a*b*c', ['2--3--4-and-abc']],
  ['## snake _a_b_ c', ['snake-a_b-c']],
  ['## _a_ b_c_ _d', ['a-b_c_-_d']],
]);

check('accents and other non-ASCII letters', [
  ['## Café Ünïcode Straße ÉCOLE', ['café-ünïcode-straße-école']],
  ['## 日本語 の見出し', ['日本語-の見出し']],
  ['## İstanbul ΑΣ', ['i\u0307stanbul-ασ']],
  ['## x² ½ ٣ Ⅷ ⓐ', ['x--٣-ⅷ-ⓐ']],
  ['## zero\u200Dwidth', ['zero\u200Dwidth']],
]);

check('emoji', [
  ['## Ship it 🚀 now', ['ship-it--now']],
  ['## Ship it :rocket: now', ['ship-it-rocket-now']],
  ['## :+1: ok', ['1-ok']],
]);

check('entities', [
  ['## A & B &amp; C &copy; D', ['a--b--c--d']],
  ['## 5 &lt; 6 &#35; &#x41; &hellip;', ['5--6--a-']],
  ['## foo&nbsp;bar', ['foobar']],
  ['## caf&eacute; &alpha; &foo; &copy', ['café-α-foo-copy']],
]);

check('repeated headings are numbered', [
  ['## Repeat\n## Repeat\n## Repeat-1\n## Repeat', ['repeat', 'repeat-1', 'repeat-1-1', 'repeat-2']],
  ['# Foo\n# Foo-1\n# Foo', ['foo', 'foo-1', 'foo-2']],
  ['## Case FOO\n## case foo', ['case-foo', 'case-foo-1']],
  ['## !!!\n## !!!', ['-1']],
]);

check('setext headings', [
  ['Setext *one*\n===', ['setext-one']],
  ['Setext two\nlines\n---', ['setext-twolines']],
  ['1. one\n\n   Setext in item\n   ---', ['setext-in-item']],
  ['> quote\n---', []],
  ['text\n***\n\nnot setext\n\n---', []],
]);

check('ATX heading forms', [
  ['## Trailing hashes ##', ['trailing-hashes']],
  ['## Closed #hash#', ['closed-hash']],
  ['## Closed \\#', ['closed-']],
  ['#\tTab heading', ['tab-heading']],
  ['   ### Three spaces', ['three-spaces']],
  ['Paragraph\n## Interrupts', ['interrupts']],
  ['####### seven', []],
  ['#nospace', []],
  ['##', []],
]);

check('headings inside lists and quotes', [
  ['- ## In list', ['in-list']],
  ['- item\n  ## Nested in item', ['nested-in-item']],
  ['> ## In quote', ['in-quote']],
]);

check('code and comments hold no headings', [
  ['```\n# not a heading\n```', []],
  ['~~~\n``` \n# still code\n~~~', []],
  ['    # indented code', []],
  ['<!--\n# commented\n-->', []],
  ['## Comment <!-- hidden --> here', ['comment--here']],
]);

check('HTML headings', [
  ['<h2>Raw heading</h2>', ['raw-heading']],
  ['<h1 align="center">\n  Project Title\n</h1>', ['--project-title']],
  ['<h1 align="center"><img src="a.png"> Name &amp; more</h1>', ['-name--more']],
  ['<h1>\n  <br>\n  <a href="x">Two</a>\n  words\n</h1>', ['----two--words']],
  ['<h2>\n\t\t<a href="x">Tabs</a>\n\t\t<br>\n\t\t<sup>are removed</sup>\n\t</h2>', ['tabsare-removed']],
  ['text <h3>Inline raw</h3> more', ['inline-raw']],
  ['## <em>html</em> tag', ['html-tag']],
  ['<details>\n<summary>s</summary>\n\n## In details\n\n</details>', ['in-details']],
  ['<div>\n## In html block\n</div>', []],
]);

check('explicit HTML anchors', [
  ['<a id="custom-id"></a>\n<a name="Custom-Name"></a>', ['custom-id', 'custom-name']],
  ['<div id="divid">x</div>', ['divid']],
  ['text <a name="inline-name">x</a>', ['inline-name']],
  ["<a id=unquoted></a> <a id='single'></a> <A ID=\"upper\"></A>", ['unquoted', 'single', 'upper']],
  ['<h2 id="own">Raw with id</h2>', ['raw-with-id', 'own']],
  ['`<a id="incode"></a>`', []],
  ['```html\n<a id="infence"></a>\n```', []],
  ['<!-- <a id="incomment"></a> -->', []],
  ['\\<a id="escaped"></a>', []],
]);

check('front matter is not a heading', [
  ['---\ntitle: Page\n---\n\n# Real', ['real']],
  ['---\n\nText\n\n---\n\n# Real', ['real']],
]);
