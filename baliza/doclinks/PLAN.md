# doclinks

Goal: anyone with a Markdown repository can run one command and see every broken relative link and heading anchor, with its file and line.

## Out of scope
- Checking external URLs (http, https, mailto)
- Fixing links automatically
- Markdown dialects other than GitHub's
- Configuration files and plugins
- Publishing to npm; the package is only made ready for it

## Markers

### M1 — Check one file
Outcome: `node bin/doclinks.js FILE` prints each broken heading anchor and relative link of that file as `file:line: reason`.

This marker holds the riskiest unknown: matching the anchors GitHub generates without a Markdown library. Start there. The anchor tests cover punctuation, inline code and links in headings, accents and other non-ASCII letters, emoji, repeated headings, setext headings and explicit HTML anchors (`id` and `name`). Take the expected values from GitHub's documentation or rendered pages, not from our own output.

The link tests cover inline links, images, reference links, percent-encoded paths, titles, and links inside code blocks, inline code and HTML comments, which are ignored. In this marker, an anchor in another file is not checked, only that the file exists.

Create `package.json` here, with no dependencies of any kind.

Done when:
- `node --test test/anchors.test.js`
- `node --test test/links.test.js`

### M2 — Check a whole repository
Outcome: `node bin/doclinks.js [DIR]` checks every Markdown file under the folder, including anchors in other files, and exits with 1 when any link is broken.

Exit codes: 0 when all links are good, 1 when any is broken, 2 when the command is used wrongly. Skip `.git`, `node_modules` and files ignored by git; it must also work in a folder that is not a git repository. A link that starts with `/` resolves from the root of the checked folder. Letter case in paths matters on every system, as it does on GitHub. The tests run the command itself over small fixture repositories, one good and one with each kind of broken link.

Done when:
- `node --test test/repository.test.js`

### M3 — Ready for strangers
Outcome: someone who has never seen the project can install it from the repository, run it and understand the result from the README alone.

Add the README (what it checks, what it does not, usage, exit codes, use in CI), the MIT license, the `bin` and `files` fields of the package, and a GitHub Actions workflow that runs the tests on the supported Node versions. The package test packs the project, installs the result in a temporary folder and runs `doclinks` from there. Broken links in test fixtures must not make the check of our own repository fail; build them in temporary folders when the tests run.

Done when:
- `node --test`
- `node --test test/package.test.js`
- `node bin/doclinks.js .`
- owner: The README tells a newcomer what doclinks does and how to use it.
