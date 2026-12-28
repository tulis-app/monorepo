---
description: Apply the fixes Tulis offers, one at a time or all together, and undo them if you need to.
---

# Fix a page

Fix a page after Tulis has flagged it. Tulis can make some changes for you, and leaves the rest to you.

## In VS Code

First, select **Validate** to [check the page](check-a-page.md).

### Fix one flag

1. Put the cursor on the flagged text.
2. To see the fixes, press **Ctrl+.** (Mac: **Cmd+.**).
3. Select the fix that starts with **Tulis:**.

You can also use the side panel: select the Tulis count in the status bar, select the flag, then select **Apply**.

### Fix all of them

1. In the side panel, select **Review all fixes**. The button shows how many there are. VS Code opens a preview with nothing ticked.
2. In the preview, select the checkbox beside each change you want. The checkbox beside the file name ticks them all.
3. Select **Apply**.

Tulis checks the page again. To keep the changes, save the page.

### Undo a fix

Press **Ctrl+Z** (Mac: **Cmd+Z**) in the page. Tulis checks it again after a short pause.

## On the command line

1. Preview the fixes. Nothing is saved yet:

   ```bash
   tulis fix docs/guides/reset-an-access-token.md
   ```

2. Save them:

   ```bash
   tulis fix docs/guides/reset-an-access-token.md --write
   ```

   ```text
   docs/guides/reset-an-access-token.md
   5 fixes saved. 3 flags need a person: tulis check docs/guides/reset-an-access-token.md
   ```

By default, `tulis fix` covers only the lines you changed. To cover the whole page, add `--scope file`, and add `--write` too when you want to save:

```bash
tulis fix docs/guides/reset-an-access-token.md --scope file
```

### Undo saved fixes

Tulis has no undo command. Before you save fixes, commit your work, which saves a version of it in Git. Then you can see what changed:

```bash
git diff docs/guides/reset-an-access-token.md
```

> [!WARNING]
> The next command throws away every change to the page that you haven't committed, including your own edits.

To go back to the last committed version:

```bash
git restore docs/guides/reset-an-access-token.md
```

## What has no automatic fix

Tulis offers fixes for these, when it can change them safely:

- Word choices, such as changing "e-mail" to "email".
- Sentences that are close to a common sentence pattern.
- Punctuation at the end of steps and headings.
- Bold, quotes, or code around the names of buttons and menus.
- Capitals and colons in labels such as **Note:**.
- Language names, shell prompts, and the marks that open and close code blocks.

The rest is yours to change, for example the capitals in a heading or the kind of note you use, because Tulis can't make those changes safely. In VS Code, such a flag says **No automatic fix** when you point to it. On the command line, `tulis fix` counts these flags as **need a person**.
