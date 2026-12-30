---
description: Every field of .tulis/variants.yaml, the limits, and an example of each kind of entry.
---

# Word groups

A word group is a set of words that Tulis counts together. Tulis comes with [a list of groups](https://github.com/tulis-app/monorepo/blob/main/packages/pena/seeds/variants.yaml). Your team adds and changes groups in `.tulis/variants.yaml`. Tulis uses the file as it is on your computer, committed or not.

## The file

| Key        | What it holds                          | Allowed values |
| ---------- | -------------------------------------- | -------------- |
| `version`  | The file's format                      | `1`            |
| `groups`   | Your word groups and changes           | Up to 1000     |
| `rejected` | Pairs your team doesn't want suggested | Up to 1000     |

## Fields of a group

| Field       | What it holds                    | When to use it                         |
| ----------- | -------------------------------- | -------------------------------------- |
| `id`        | The group's name                 | Always                                 |
| `kind`      | `synonym` or `verb-noun`         | For your own group, or to replace one  |
| `variants`  | 2 to 20 words that mean the same | `synonym`                              |
| `noun`      | The noun                         | `verb-noun`                            |
| `verb`      | The verb                         | `verb-noun`                            |
| `preferred` | The word your team chose         | `synonym`, or a built-in synonym group |
| `enabled`   | `false` turns the group off      | To turn a group off                    |
| `source`    | `discovered`                     | Tulis adds it to pairs you accept      |

An `id` has lower-case letters and digits, with single `-` between parts, up to 64 characters. Use each `id` once. A word has up to 100 characters. A `rejected` entry holds only `variants`, a list of 2 to 20 words.

## Kinds of entry

### Words that mean the same

```yaml
version: 1
groups:
  - id: folder
    kind: synonym
    variants: ["folder", "directory"]
    preferred: folder
```

`preferred` is optional, and must be one of the `variants`.

### A verb and a noun

```yaml
version: 1
groups:
  - id: sign-off
    kind: verb-noun
    noun: "sign-off"
    verb: "sign off"
```

### Choose a word in a built-in group

```yaml
version: 1
groups:
  - id: email
    preferred: email
```

### Turn off a built-in group

```yaml
version: 1
groups:
  - id: dropdown
    enabled: false
```

### Replace a built-in group

Give your group the same `id` as the built-in one:

```yaml
version: 1
groups:
  - id: website
    kind: synonym
    variants: ["website", "web site", "web-site"]
```

Your group also turns off a built-in group when it holds one of that group's words. Capitals, spaces, and hyphens don't make words different here.

### Reject a pair

```yaml
version: 1
rejected:
  - variants: ["page", "screen"]
```

## Mistakes

| In the file                                       | What Tulis does                                               |
| ------------------------------------------------- | ------------------------------------------------------------- |
| A wrong value, or YAML it can't read              | Stops and names the line. VS Code says the page isn't checked |
| An unknown key                                    | Warns and ignores it                                          |
| A newer `version`                                 | Warns, and skips what it can't use                            |
| No `version`                                      | Warns and reads the file as version 1                         |
| `enabled: false` for an `id` that isn't built in  | Warns                                                         |
| `preferred` alone for an `id` that isn't built in | Warns                                                         |

The file can be up to 256 KB.
