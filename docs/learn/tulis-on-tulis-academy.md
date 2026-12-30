---
description: What Tulis found when we checked Tulis Academy with it, what we fixed, and what we left.
---

# Tulis on Tulis Academy

These pages are a docs set too, so we checked them with Tulis. Here's what it found, what we changed, and what we left alone.

This is one small docs set, written by people who know the tool. It shows how Tulis behaves here, and proves little about your docs. For a larger test, on public docs we didn't write, read [how often it's right](https://github.com/tulis-app/.github/blob/main/profile/README.md#how-often-its-right).

## The numbers

We measured the **Before our edits** column on 28 December 2026. We measured the **After our edits** column on 30 December 2026, after we added one more page besides this one. Both times, every page was checked in full. The numbers change as the pages do. The home page isn't counted, because Tulis leaves out `README.md` files by default.

| Measure                    | Before our edits | After our edits |
| -------------------------- | ---------------- | --------------- |
| Docs read                  | 24               | 26              |
| Conventions learned        | 16               | 19              |
| Checks with no clear style | 2                | 1               |
| Pages checked              | 24               | 26              |
| Flags                      | 9                | 16              |
| **Strong** flags           | 2                | 2               |
| **Hint** flags             | 7                | 14              |

The **After our edits** column includes this page.

Flags went up, and that's worth knowing. Before, our pages were split on where to put the purpose of an action, so Tulis flagged neither order. Once one order was a convention, it flagged the five sentences that still use the other. Adding this page brought one flag on its title, and moved the counts enough to flag two sentences in a lesson.

### Run by run

We made these runs for this page by replaying our edits, one page at a time. Each point is one run, after we edited one more page. Every run reads a fresh copy with one commit, so the age of a page plays no part. The line shows how often our pages put the purpose first.

![A line graph of ten runs. The share of sentences that put the purpose first rises from 60% to 89%, and passes the dashed 80% line on the eighth run.](../images/tulis-on-tulis-academy.svg)

| Measure           | First run        | Last run         |
| ----------------- | ---------------- | ---------------- |
| **Purpose first** | 60.4% (29 of 48) | 89.1% (41 of 46) |
| Flags             | 9                | 16               |

The share passed 80% on the eighth run, and only then did Tulis call it a convention across all the pages. Flags about it began on the third run: Tulis compares a page with pages of its type first, and our how-to guides got there before the rest.

## The house style it found

These are some of the rows from `tulis report --format markdown`. **Share** is how much of the time the pages do it, and **Uses** counts the times.

| What                        | House style             | Share | Uses       |
| --------------------------- | ----------------------- | ----- | ---------- |
| **Purpose clause position** | Purpose first           | 89%   | 41 of 46   |
| **Procedure introduction**  | No clear style          | 78%   | 21 of 27   |
| **Page title case**         | Sentence case           | 95%   | 19 of 20   |
| **Lower heading case**      | Sentence case           | 99%   | 182 of 183 |
| **Heading end punctuation** | No punctuation          | 100%  | 263 of 263 |
| **Step numbering**          | Sequential (`1. 2. 3.`) | 100%  | 29 of 29   |
| **Step end punctuation**    | Period                  | 100%  | 56 of 56   |
| **Step opening**            | Imperative verb         | 97%   | 83 of 86   |
| **UI label format**         | Bold                    | 100%  | 42 of 42   |
| **Vscode**                  | vs code                 | 100%  | 46 of 46   |

**Period** means a full stop. **Vscode** is the check on how you spell VS Code, and Tulis shows its words in lower case.

## What it helped us fix

### A habit we hadn't settled

The purpose of an action came first in some sentences and last in others. Microsoft's guide puts it first, so we turned round 14 sentences that read as well or better that way. **Purpose first** went from 60% (29 of 48) to 89% (41 of 46). Tulis counts only sentences it's sure about, and recognised 12 of the 14 in their new order. For example:

| Before                                 | After                                           |
| -------------------------------------- | ----------------------------------------------- |
| `Select it to open the list of flags.` | `To open the list of flags, select the result.` |

### A step without a full stop

One step ended in a bold question, so it had no full stop of its own. Tulis marked it **Strong**. We added a few words after the question, and all 56 steps Tulis counted now end the same way.

## What we left, and why

A flag is a suggestion. We didn't bend a sentence to please the tool.

| Flags                                | What Tulis saw                                               | Our verdict                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Two on **Step opening**              | Steps that start `Preview the`                               | Tulis misread them. It took `Preview` for a noun, and here it's a verb.                                                                 |
| One on **Step opening**              | A step that starts `Optional: after`                         | Deliberate. The step says where the word goes before it says what to do.                                                                |
| Six on **Procedure introduction**    | A sentence ending in a colon, where a heading alone is usual | Deliberate. Each sentence adds something: a condition, what happens, what the steps do, where to run commands, or whose setting to use. |
| One on **Lower heading case**        | The heading `Strong or Hint`                                 | Deliberate. **Strong** and **Hint** are names on screen.                                                                                |
| One on **Page title case**           | The title of this page                                       | Tulis misread it. `Academy` is part of a name, and Tulis didn't know that.                                                              |
| Two on **Purpose clause position**   | `files to read` and `a folder to keep the copy in`           | Tulis misread them. The words describe the files and the folder, not the purpose of an action.                                          |
| Three on **Purpose clause position** | Sentences with the purpose last                              | Deliberate. A long purpose, or two actions in order, read better this way.                                                              |

When Tulis checks a page, it leaves that page out of the counts, and compares it with pages of its type first. That's why a page can be flagged for something that has no clear style across all the pages. [How Tulis decides what to flag](how-tulis-decides.md) explains this.

## What Tulis didn't check

Tulis checks how your pages do things, compared with each other. It didn't check spelling, facts, tone, links, or whether a step works.

- Sample output on these pages was compared with real runs of the commands.
- An automated test checks the links and pictures, and fails when a command or setting has no docs.
- Tone and facts need a reader. Not every step has been tried in every setup.

## Try it yourself

1. [Install Tulis](first-run-on-the-command-line.md#install-tulis) on the command line, if you haven't yet.
2. Copy the repo that holds these pages:

   ```bash
   git clone https://github.com/tulis-app/monorepo
   ```

3. Open the new folder:

   ```bash
   cd monorepo
   ```

4. Show the report:

   ```bash
   tulis report
   ```

5. Check one page:

   ```bash
   tulis check --scope file docs/how-to/check-a-page.md
   ```

Your numbers can differ from ours. The pages keep changing, and a copy with history gives newer pages more weight, which can move a flag between **Strong** and **Hint**.
