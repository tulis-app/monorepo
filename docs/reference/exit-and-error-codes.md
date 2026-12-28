---
description: The exit codes of the tulis command and every error code in its JSON output.
---

# Exit and error codes

An exit code is the number a command ends with, which scripts read.

## Exit codes

| Code | When                                                                                    |
| ---- | --------------------------------------------------------------------------------------- |
| `0`  | The command ran. This includes `tulis check` with flags, and pages that weren't checked |
| `1`  | `tulis check` with `--fail-on` found a flag at that level                               |
| `2`  | The command couldn't run or finish                                                      |

| `--fail-on` | Exits with 1 when                           |
| ----------- | ------------------------------------------- |
| `none`      | Never (the default)                         |
| `strong`    | A page has a **Strong** flag                |
| `hint`      | A page has any flag, **Strong** or **Hint** |

## Error codes

With `--format json`, a run that exits with 2 has an `error` object with a `code` and a `message`. The codes are fixed: they're never renamed. The message is for people and can change.

| Code                       | Cause                                                                                                | What to do                                            |
| -------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| `usage`                    | A wrong or missing command, option, or value                                                         | Read the message, and see [Commands](commands.md)     |
| `git-not-usable`           | Git is missing, too old, or won't run                                                                | Install Git 2.25 or later, or set `TULIS_GIT`         |
| `git-failed`               | A git command stopped                                                                                | Run `git status` and fix what it reports              |
| `folder-not-usable`        | The current folder, or a folder you named, can't be opened                                           | Use a folder that exists                              |
| `not-a-git-repo`           | The folder isn't in a git repo                                                                       | Run Tulis in your docs repo                           |
| `repo-refused`             | Git blocks the folder, because another user owns it                                                  | If you trust it, run the command the message shows    |
| `no-prod-branch`           | The main branch can't be found                                                                       | Fetch it, or set `prodBranch`                         |
| `unclear-prod-branch`      | `tulis init` can't tell which branch is the main one                                                 | Set `prodBranch`                                      |
| `team-file-problem`        | A file in `.tulis` has a mistake                                                                     | Fix the lines named                                   |
| `page-not-usable`          | The page is missing, not a file, or outside the repo. For `tulis fix`, also a link or an unsafe name | Check the path                                        |
| `base-not-usable`          | `--base` names no commit or branch                                                                   | Use a name that's in your copy, such as `origin/main` |
| `page-changed`             | The page changed while `tulis fix` ran                                                               | Run it again                                          |
| `page-not-utf8`            | `tulis fix` can't save a page that isn't UTF-8                                                       | Save the page as UTF-8                                |
| `cache-problem`            | The cache can't be read or written                                                                   | Check the `.git` folder's permissions                 |
| `review-file-problem`      | The `tulis discover` review file can't be used                                                       | Fix the lines named                                   |
| `unknown-check`            | `tulis dismiss` got a name that's no check                                                           | Copy the ID from a flag                               |
| `team-choice`              | The check is for a term your team chose                                                              | Use an ignore comment                                 |
| `no-writer-name`           | Your git user name isn't set                                                                         | Set `user.name` in git                                |
| `not-saved`                | A team file couldn't be written                                                                      | Read the message and fix the file                     |
| `stats-damaged`            | The counts file can't be read                                                                        | Nothing: it restarts from zero                        |
| `stats-from-newer-version` | A newer Tulis saved the counts                                                                       | Update Tulis                                          |
| `no-suggestions-yet`       | No word pairs have been looked for                                                                   | Run `tulis index`                                     |
| `unknown-pair`             | No suggested pair has that ID                                                                        | Copy the ID from `tulis variants`                     |
| `id-taken`                 | A word group already has that ID                                                                     | Rename or remove it in `.tulis/variants.yaml`         |
| `unexpected`               | Anything else                                                                                        | Read the message                                      |

`tulis variants review` has no JSON output.
