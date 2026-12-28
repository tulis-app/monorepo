---
description: Check a page against your house style, in VS Code or on the command line.
---

# Check a page

Check a page while you write it, or before you ask for a review. Tulis flags what differs from your house style. By default, it looks only at the lines you changed. On a new page, that's every line.

## In VS Code

1. Open the page.
2. At the top right of the editor, select **Validate**, the checklist icon.

The status bar shows the result, for example **Tulis: 8 flags (5 strong, 3 hints)**. To open the list of flags, select the result.

Tulis checks the text as it is on screen, saved or not. It doesn't check again as you type, so select **Validate** after your edits.

VS Code checks one page at a time, against the main branch. To check several pages at once, or to compare with another branch, use the command line.

### Check the whole page

1. Open the Settings editor with **Ctrl+,** (Mac: **Cmd+,**).
2. Search for this setting:

   ```text
   tulis.checkWholePage
   ```

3. Turn on **Check Whole Page**. Pages you've already checked are checked again.

### Move between flags

After you check a page, open the Command Palette with **Ctrl+Shift+P** (Mac: **Cmd+Shift+P**) and run **Tulis: Next Drift** or **Tulis: Previous Drift**. A drift is a flagged passage. The cursor moves to it, and a box shows what the flag says. After the last flag, you go back to the first.

### List flags in the Problems panel

The Problems panel is VS Code's own list of things to look at. Screen readers can announce what's in it.

1. In the Settings editor, search for this setting:

   ```text
   tulis.showInProblems
   ```

2. Turn on **Show In Problems**.
3. Open the Problems panel with **Ctrl+Shift+M** (Mac: **Cmd+Shift+M**).

   ![The Problems panel lists eight flags. A red arrow points to the first one.](../images/problems-panel.png)

It lists the flags of the pages you've checked.

## On the command line

Enter these commands in a terminal, in your docs repo. Replace the example paths with your own.

### Check one page

```bash
tulis check docs/guides/reset-an-access-token.md
```

Each flag shows its line number, what you wrote, and your house style.

### Check the whole page

```bash
tulis check docs/guides/reset-an-access-token.md --scope file
```

### Check several pages

```bash
tulis check docs/guides/reset-an-access-token.md docs/guides/share-a-laci.md
```

Each page gets its own result, and the last line adds them up:

```text
...
docs/guides/share-a-laci.md
No flags. Changed lines checked.

2 pages: 2 checked, 8 flags (5 strong, 3 hints)
```

### Compare with another branch

A branch is one version of the files in your repo. By default, the lines you changed are those that are new since your branch left the main branch. If your work started from another branch, name that branch after `--base`:

```bash
tulis check docs/guides/reset-an-access-token.md --base origin/release-2
```

Replace `release-2` with the name of the branch. `origin/` means the copy on the server, as your computer last saw it. Leave it out for a branch that's only on your computer. Tulis still learns your house style from the main branch.

## If a page isn't checked

A message that starts with **Not checked** says why Tulis skipped the page. For example, the page is outside your docs set (the files your team's settings tell Tulis to read), or it isn't a Markdown page. To fix it, see [Solve common problems](solve-common-problems.md).
