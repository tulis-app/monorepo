---
description: See how often you have checked pages, fixed flags, and dismissed them, counted on your computer.
---

# See your Tulis counts

To see how you've used Tulis in one repo, use `tulis stats`. The counts stay on your computer; [Privacy](../../PRIVACY.md) says what they hold.

## In VS Code

VS Code has no view of the counts. What you do there is counted too, so use the command line to see it.

## On the command line

In your docs repo, enter:

```bash
tulis stats
```

```text
  Used                 1 day, 28 Dec 2026
...
  Pages with no flags  0
  Fixes                1 previewed, 0 saved
  Suggested pairs      0 accepted, 0 rejected
  Last full index      0.1 s for 12 docs
...
  Check                    Strong  Hint  Fixed  Dismissed
  -------------------------------------------------------
...
Counts only, kept on this computer. A flag counts each time it is shown.
```

| Line                    | What it counts                                       |
| ----------------------- | ---------------------------------------------------- |
| **Used**                | The days you used Tulis here, and the first and last |
| **Pages checked**       | Pages checked, and how many checks you ran           |
| **Pages with no flags** | Checked pages that had no flags                      |
| **Fixes**               | Times you previewed fixes, and times you saved some  |
| **Suggested pairs**     | Word pairs you accepted and rejected                 |
| **Last full index**     | How long the last `tulis index` took                 |
| **Tulis version**       | The version you're running                           |
| **Strong** and **Hint** | Times a flag of that check was shown                 |
| **Fixed**               | Flags of that check that you fixed with Tulis        |
| **Dismissed**           | Times you dismissed that check                       |

Checks from your own word groups are added up in one row, **Your own word groups**.

## Clear the counts

This clears the counts and the cache for the repo:

```bash
tulis clean --all
```
