# doclinks

doclinks finds the broken relative links and heading anchors in the Markdown files of a repository. It follows GitHub's rules, so a link it accepts is one that works for people who read the repository there.

Suppose the README of a project holds these lines:

```markdown
# My project

Start with the [guide](docs/guide.md), then see how to [set it up](docs/guide.md#set-up).
The [license](LICENCE) is at the root.
```

`docs/guide.md` exists but has no "Set up" heading, and the file is named `LICENSE`. Run doclinks in the folder of the project and it prints one line for each broken link:

```text
README.md:3: anchor not found: docs/guide.md#set-up
README.md:4: file not found: LICENCE
```

Each line is the file, the line number of the link, and what is wrong with it. When every link is good, doclinks prints nothing.

## Install

You need [Node.js](https://nodejs.org) 22 or later, and git if the folder you check is a git repository. doclinks has no other dependencies.

It is not on npm yet, so install it from a clone of this repository. In the folder of the clone, run:

```sh
npm install --global .
```

The installed command runs from the clone, so keep that folder. To remove the command, run `npm uninstall --global doclinks`.

## Usage

```sh
doclinks             # check every Markdown file under the current folder
doclinks docs        # check every Markdown file under docs
doclinks README.md   # check one file
```

There are no options and no configuration file. In a git repository, doclinks skips the files that git ignores. It always skips `node_modules`.

### Exit codes

| Code | Meaning |
| --- | --- |
| 0 | No broken links |
| 1 | At least one broken link |
| 2 | The check could not run: wrong usage, a path that does not exist, or git failed |

## What it checks

- **Files and folders**: the target of a relative link or image must exist, with the same letter case. `Guide.md` and `guide.md` are different files on GitHub, even if your disk treats them as one.
- **Anchors**: `#set-up` must match a heading, or an HTML `id` or `name`, in the same file or in the Markdown file the link leads to. For a link to a folder, that file is its README.
- **Every way to write a link**: inline links, images, reference links, and HTML `<a href>`, `<img src>` and `<img srcset>`. Links in code blocks, inline code and HTML comments are ignored.

A link that starts with `/` begins at the folder you check. If you check a single file, it begins at the root of its git repository.

## What it does not check

- External links, such as `https:` and `mailto:`.
- Anchors in files that are not Markdown, such as `src/index.js#L10`. The file itself must exist.
- References without a definition, such as `[text][missing]`, which GitHub shows as plain text.
- Missing paths two or more levels above the repository. `../../issues` is a common way to link to the issues page on GitHub.

doclinks does not fix links. It also knows nothing about site generators: a link written for one, such as `guide` for the file `guide.md`, is reported because it does not work on GitHub.

Links to the anchors that GitHub creates for footnotes, such as `#fn-1`, are reported although they work.

## Use in CI

doclinks exits with 1 when it finds a broken link, which makes the step fail. This GitHub Actions workflow checks every push and pull request. Replace `OWNER` with the GitHub account that hosts doclinks:

```yaml
name: Links
on: [push, pull_request]
permissions:
  contents: read
jobs:
  links:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      - run: npx --yes github:OWNER/doclinks
```

## Development

There is nothing to install or build. Run the tests with `npm test`, and check the links of this repository with `node bin/doclinks.js`.

## License

[MIT](LICENSE)
