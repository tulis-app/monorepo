# Privacy

**Tulis runs on your computer and sends nothing anywhere.** It has no account, no server, no tracking and no AI service. The command line tool and the VS Code extension make no network connections.

## What Tulis reads

The docs in your repo, including unsaved changes in a doc you have open in VS Code, their git history, your Tulis settings and your git user name.

## What Tulis saves

| What                                                                                                                                   | Where                                                                       | Who can see it                                                         |
| -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| What it learned from your docs, including short pieces of their text                                                                   | `.git/tulis/` in your repo                                                  | Anyone who can open that folder. Git never commits or pushes it        |
| Usage counts, such as how many pages you checked, and the first and last day you used Tulis. No doc text, file names or people's names | `.git/tulis/stats.json`                                                     | Same as above                                                          |
| Your team's settings and word choices                                                                                                  | `.tulis/` in your repo                                                      | Your team, if you commit and push them                                 |
| Which kinds of flags you dismissed, how often and when you last did                                                                    | `.tulis/decisions/`, in a file named after your git user name               | Your team, if you commit and push it                                   |
| Words spelled more than one way, with example lines from your docs, if you run `tulis discover`                                        | `discovery-review.yaml` in the folder you run it from, or a file you choose | Anyone who can open that file, and your team if you commit and push it |

The VS Code extension also keeps the locations of folders you've used it in, in VS Code's own storage, so it doesn't repeat a message and can reopen your report.

Tulis changes a doc only when you ask it to apply a fix.

## When something can leave your computer

Only when you or your team share it, for example:

- You push your docs or the `.tulis/` folder.
- You send someone a report or your usage counts.
- You run Tulis in an online service such as GitHub Actions. It then runs on that service's machine, and its results, which can quote your docs, appear there.

VS Code, GitHub and the sites you install Tulis from have their own privacy rules.

## Delete what Tulis saved

Run `tulis clean --all` in each repo to delete everything Tulis saved in `.git/tulis/`. If you only use the VS Code extension, delete that folder yourself. Your team's `.tulis/` folder stays, because it belongs to your team, and so does any file you made with `tulis discover`.

## Changes and questions

If this ever changes, we'll update this page before the change is released. For questions, open an issue on GitHub. Issues are public, so leave out anything private.
