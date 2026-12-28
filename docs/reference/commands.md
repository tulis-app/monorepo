---
description: Every tulis command with its arguments, options, defaults, and an example.
---

# Commands

Enter these in your docs repo. For help with one command, add `--help`.

| Option            | What it does            |
| ----------------- | ----------------------- |
| `-h`, `--help`    | Shows help              |
| `-V`, `--version` | Shows the Tulis version |

Commands that take `--format` print plain text by default (`text`). For `json`, see [JSON output](json-output.md). For exit codes, see [Exit and error codes](exit-and-error-codes.md). You can also enter `tulis help` followed by a command.

## `tulis check <pages>`

Checks one or more pages against your house style.

| Argument or option  | Values                   | Default          |
| ------------------- | ------------------------ | ---------------- |
| `<pages>`           | One or more page files   | Required         |
| `--scope <lines>`   | `changed`, `file`        | `changed`        |
| `--base <commit>`   | A commit or branch       | Your main branch |
| `--fail-on <level>` | `none`, `strong`, `hint` | `none`           |
| `--format <format>` | `text`, `json`, `github` | `text`           |

`--scope file` checks the whole page. `--fail-on strong` makes the command exit with code 1 when there's a strong flag, and `--fail-on hint` when there's any flag.

```bash
tulis check docs/guides/reset-an-access-token.md --scope file
```

## `tulis fix <page>`

Shows fixes for one page, and saves them if you ask.

| Argument or option  | Values            | Default   |
| ------------------- | ----------------- | --------- |
| `<page>`            | A page file       | Required  |
| `--scope <lines>`   | `changed`, `file` | `changed` |
| `--write`           | Saves the fixes   | Off       |
| `--format <format>` | `text`, `json`    | `text`    |

```bash
tulis fix docs/guides/reset-an-access-token.md --write
```

## `tulis report`

Shows your house style.

| Option              | Values                     | Default |
| ------------------- | -------------------------- | ------- |
| `--format <format>` | `text`, `markdown`, `json` | `text`  |

```bash
tulis report --format markdown
```

## `tulis dismiss <check>`

Says a check is wrong for your docs. Five dismissals hide it.

| Argument or option  | Values                          | Default  |
| ------------------- | ------------------------------- | -------- |
| `<check>`           | A check ID, such as `ui.format` | Required |
| `--format <format>` | `text`, `json`                  | `text`   |

```bash
tulis dismiss ui.format
```

## `tulis variants`

Lists suggested word pairs. Run `tulis index` first.

| Option              | Values         | Default |
| ------------------- | -------------- | ------- |
| `--format <format>` | `text`, `json` | `text`  |

```bash
tulis variants
```

### `tulis variants review`

Asks about the suggested pairs one at a time. It needs a terminal and takes no options.

```bash
tulis variants review
```

### `tulis variants accept <ID>`

Adds a suggested pair to your word groups.

| Argument or option  | Values                      | Default  |
| ------------------- | --------------------------- | -------- |
| `<ID>`              | An ID from `tulis variants` | Required |
| `--format <format>` | `text`, `json`              | `text`   |

```bash
tulis variants accept directory-folder
```

### `tulis variants reject <ID>`

Stops suggesting a pair, for your whole team.

| Argument or option  | Values                      | Default  |
| ------------------- | --------------------------- | -------- |
| `<ID>`              | An ID from `tulis variants` | Required |
| `--format <format>` | `text`, `json`              | `text`   |

```bash
tulis variants reject directory-folder
```

## `tulis discover <folders>`

Finds words spelled more than one way, and writes a review file.

| Argument or option  | Values                       | Default                 |
| ------------------- | ---------------------------- | ----------------------- |
| `<folders>`         | One or more folders in repos | Required                |
| `--out <file>`      | Name of the review file      | `discovery-review.yaml` |
| `--format <format>` | `text`, `json`               | `text`                  |

```bash
tulis discover .
```

## `tulis index`

Reads every doc on your main branch again, and past edits.

| Option              | Values         | Default |
| ------------------- | -------------- | ------- |
| `--format <format>` | `text`, `json` | `text`  |

```bash
tulis index
```

## `tulis stats`

Shows your Tulis counts, kept on this computer.

| Option              | Values         | Default |
| ------------------- | -------------- | ------- |
| `--format <format>` | `text`, `json` | `text`  |

```bash
tulis stats
```

## `tulis init`

Creates `.tulis/config.yaml` for this repo. It doesn't change an existing one.

| Option              | Values         | Default |
| ------------------- | -------------- | ------- |
| `--format <format>` | `text`, `json` | `text`  |

```bash
tulis init
```

## `tulis clean`

Clears the cache, which is what Tulis saved about what it read.

| Option              | Values                | Default |
| ------------------- | --------------------- | ------- |
| `--all`             | Clears your stats too | Off     |
| `--format <format>` | `text`, `json`        | `text`  |

```bash
tulis clean
```

## `tulis <flower>`

Try typing a flower's name :)
