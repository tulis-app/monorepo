---
description: Answer the word pairs that Tulis suggests, so that it checks them as one group.
---

# Review word pairs

Tulis suggests a pair when your docs may use two words for one thing. Review the pairs to tell it which ones do mean the same.

A pair comes from your published docs: sentences that are the same except for those words, or past edits that swapped one word for the other.

## What your answer saves

| Answer                | What Tulis saves in `.tulis/variants.yaml`                                |
| --------------------- | ------------------------------------------------------------------------- |
| **Yes**               | A word group, so Tulis checks the two words together                      |
| **No**                | The pair under `rejected`, so Tulis doesn't suggest it to your team again |
| **Not now**, or later | Nothing                                                                   |

A **Yes** doesn't say which word is right. Your docs decide, or you can [choose a term](choose-a-term.md). If a word in the pair is already in a group that comes with Tulis, that group is turned off, and Tulis tells you.

Your answers reach your team when you commit `.tulis/variants.yaml`.

## In VS Code

1. Select **Validate** on a page. If the page uses a word from a suggested pair, the side panel shows **Same meaning in your docs?** above the two words.
2. Select **Yes**, **No**, or **Not now**.

To answer other pairs, open **Suggested word pairs** in the side panel, then select **Yes** or **No** beside a pair.

## On the command line

1. Read your docs and look for pairs:

   ```bash
   tulis index
   ```

2. List the pairs:

   ```bash
   tulis variants
   ```

   ```text
   1 suggested word pair

     Words              Sentences  Pages  Edits  ID
     ------------------------------------------------------------
     directory, folder          2      8      -  directory-folder

     One by one  tulis variants review
     Accept      tulis variants accept <ID>
     Reject      tulis variants reject <ID>
   ```

3. Answer them one at a time:

   ```bash
   tulis variants review
   ```

   For each pair, enter `y` for yes, `n` for no, or `q` to stop. To decide later, press **Enter**.

To answer one pair without the questions, use its ID. To accept it:

```bash
tulis variants accept directory-folder
```

To reject it:

```bash
tulis variants reject directory-folder
```
