---
description: Every setting in .tulis/config.yaml, with its default and allowed values.
---

# Settings

Your team's settings are in `.tulis/config.yaml`, at the top of your repo. The file is optional, and every key in it is optional. Tulis uses the file as it is on your computer, committed or not. [`tulis init`](commands.md#tulis-init) creates it.

## Top-level keys

| Key               | What it sets                                               | Default               | Allowed values                                     |
| ----------------- | ---------------------------------------------------------- | --------------------- | -------------------------------------------------- |
| `version`         | The file's format                                          | `1`                   | A whole number, 1 or more                          |
| `prodBranch`      | Your main branch                                           | `main`                | A branch name                                      |
| `threshold`       | The share of uses a convention needs                       | `0.8`                 | 0.5 to 1                                           |
| `minDocs`         | The docs a convention needs                                | `5`                   | 1 to 1000000                                       |
| `maxFileSize`     | The largest file Tulis reads                               | `1MB`                 | 1KB to 10MB, such as `500KB`, or a number of bytes |
| `include`         | The files Tulis reads                                      | `**/*.md`, `**/*.mdx` | 1 to 200 patterns                                  |
| `exclude`         | Files to leave out                                         | None                  | Up to 200 patterns                                 |
| `defaultExcludes` | Whether to leave out the [default list](#default-excludes) | `true`                | `true`, `false`                                    |
| `docTypes`        | How Tulis knows a doc's type                               | Folder names          | See [Doc types](#doc-types)                        |
| `tuning`          | Fine adjustments                                           | See [Tuning](#tuning) | See [Tuning](#tuning)                              |

A pattern is a path from the top of the repo, using `/`. `*` matches within a name, `**` matches any number of folders, `?` matches one character, `[ab]` matches one of those characters, and `{a,b}` matches either word. A pattern can't start with `/` or `!`, go up a folder with `..`, contain a backslash, or be longer than 500 characters.

## Doc types

| Key                       | What it sets                                 | Default  | Allowed values                                                                |
| ------------------------- | -------------------------------------------- | -------- | ----------------------------------------------------------------------------- |
| `docTypes.frontmatterKey` | The field at the top of a page with its type | None     | Letters, digits, `_`, or `-`, up to 64. Starts with a letter or `_`           |
| `docTypes.rules`          | Types by file pattern                        | None     | Up to 100 rules                                                               |
| `type` (in a rule)        | The type's name                              | Required | Letters, digits, spaces, `_`, or `-`, up to 64. Starts with a letter or digit |
| `include` (in a rule)     | The files of that type                       | Required | 1 to 50 patterns                                                              |

A doc's type comes from its field, then the first matching rule, then its first folder inside your docs folder.

## Tuning

| Key                                | What it sets                                                         | Default | Allowed values |
| ---------------------------------- | -------------------------------------------------------------------- | ------- | -------------- |
| `tuning.docTypeMinDocs`            | Docs a type needs to get its own comparison in the report            | `5`     | 1 to 1000000   |
| `tuning.confidenceWeights.share`   | How much the share counts towards **Strong**                         | `0.4`   | 0 to 1         |
| `tuning.confidenceWeights.docs`    | How much the number of docs counts                                   | `0.2`   | 0 to 1         |
| `tuning.confidenceWeights.recency` | How much newer docs count                                            | `0.2`   | 0 to 1         |
| `tuning.confidenceWeights.history` | How much past edits count                                            | `0.2`   | 0 to 1         |
| `tuning.historyMaxCommits`         | The most commits read for past edits                                 | `5000`  | 1 to 1000000   |
| `tuning.bulkCommitMaxFiles`        | A commit that changes more files than this isn't read for past edits | `50`    | 1 to 1000000   |
| `tuning.templateMaxEditDistance`   | Words a common sentence may have that yours lacks                    | `1`     | 0 to 5         |
| `tuning.recencyHalfLifeDays`       | Days after which a doc counts half as much                           | `730`   | 1 to 36500     |

The key `tuning.confidenceWeights` holds the four weights. At least one of them must be above 0.

## Default excludes

| Pattern                                                                     | Leaves out                  |
| --------------------------------------------------------------------------- | --------------------------- |
| `**/{ar,bn,de,es,fa,fr,he,hi,id,it,ja,ko,nl,pl,pt,ru,sv,th,tr,uk,vi,zh}/**` | Translation folders         |
| The same codes followed by a region, such as `pt-BR`                        | Translation folders         |
| `**/zh-{hans,hant,Hans,Hant}/**`                                            | Chinese translations        |
| `**/.github/**`, `**/.gitlab/**`                                            | Files for GitHub and GitLab |
| `**/vendor/**`, `**/node_modules/**`                                        | Code from others            |
| `**/{README,CHANGELOG}.{md,mdx}`                                            | Readme and change log files |

## Full example

```yaml
version: 1
prodBranch: main
threshold: 0.8
minDocs: 5
maxFileSize: 1MB
include:
  - "docs/**/*.md"
  - "docs/**/*.mdx"
exclude:
  - "docs/archive/**"
defaultExcludes: true
docTypes:
  frontmatterKey: type
  rules:
    - type: reference
      include:
        - "docs/reference/**"
tuning:
  docTypeMinDocs: 5
  confidenceWeights:
    share: 0.4
    docs: 0.2
    recency: 0.2
    history: 0.2
  historyMaxCommits: 5000
  bulkCommitMaxFiles: 50
  templateMaxEditDistance: 1
  recencyHalfLifeDays: 730
```

## Mistakes

| In the file                          | What Tulis does                                               |
| ------------------------------------ | ------------------------------------------------------------- |
| An unknown key                       | Warns and ignores it                                          |
| No `version`                         | Warns and reads the file as version 1                         |
| A newer `version`                    | Warns, and uses the default for settings it can't use         |
| A wrong value, or YAML it can't read | Stops and names the line. VS Code says the page isn't checked |

The file can be up to 64 KB.
