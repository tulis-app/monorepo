---
description: Check a practice page with Tulis in VS Code, fix it, and see the flags go down.
---

# Your first run in VS Code

You'll check a new page against the house style of a small docs set, fix most of what Tulis finds, and check it again. It takes about 10 minutes.

You need:

- VS Code 1.107 or later.
- [Git](https://git-scm.com) 2.25 or later.

The practice repo holds the docs of Jendela, a made-up file sharing service. A repo is a folder of files with its history, and a branch is one version of those files. The main branch has 12 published pages. The branch you'll use adds one page that drifts from the house style on purpose.

## Install Tulis

1. In VS Code, open the Extensions view with **Ctrl+Shift+X** (Mac: **Cmd+Shift+X**).
2. Search for `Tulis`.
3. On **Tulis** by `tulis-app`, select **Install**. If VS Code asks whether you trust the publisher, check that it's `tulis-app` before you agree.

## Get the practice docs

1. Open the Command Palette with **Ctrl+Shift+P** (Mac: **Cmd+Shift+P**), and run **Git: Clone**. Cloning copies the repo to your computer.
2. Paste this address, then press **Enter**:

   ```text
   https://github.com/tulis-app/demo-docs
   ```

3. Choose a folder to keep the copy in, then select **Select as Repository Destination**.
4. When VS Code asks whether to open the repository, select **Open**.

VS Code opens the folder in Restricted Mode, and Tulis stays paused until you trust it:

1. In the banner at the top of the window, select **Manage**. If VS Code asks whether you trust the authors of the files instead, select **Yes, I trust the authors** and skip the next step.

   ![The Restricted Mode banner, with a red arrow pointing to Manage.](../images/restricted-mode.png)

2. Select **Trust**, then close the **Workspace Trust** page.

Now switch to the branch with the new page:

1. In the status bar, at the bottom of the window, select **main**.
2. In the list that opens, select **origin/reset-an-access-token**. The status bar now shows **reset-an-access-token**.

   ![The list of branches, with a red arrow pointing to origin/reset-an-access-token.](../images/choose-branch.png)

## See the house style

In the Command Palette, run **Tulis: Open House Style Report**.

A report opens. It says **Tulis learned 13 conventions from 12 docs.** In its tables:

- **What** is the thing Tulis looked at.
- **Your house style** is what your docs do.
- **Share** is how much of the time they do it.
- **Uses** counts the times, and **Docs** counts the docs.

## Check the new page

1. Open the Explorer with **Ctrl+Shift+E** (Mac: **Cmd+Shift+E**), then open `docs/guides/reset-an-access-token.md`.
2. At the top right of the editor, select **Validate**, the checklist icon.

   ![The top right of the editor, with a red arrow pointing to the Validate icon.](../images/validate-button.png)

The status bar says **Tulis: 8 flags (5 strong, 3 hints)**. In the page, strong flags have a shaded background and hints have a dotted underline.

## Read a flag

1. In the status bar, select **Tulis: 8 flags (5 strong, 3 hints)**. The Tulis side panel opens with a list of flags.

   ![A red arrow points to the flag count in the status bar. The side panel lists eight flags, each with what you wrote, the house style, and how many docs use it.](../images/side-panel.png)

2. In the list, select **UI label format**.

The flag says:

- **You wrote: Quotes**, which is what's on line 13.
- **House style: Bold**, which is what your docs do instead.
- **Used in: 12 of 12 docs (all doc types)**, the proof in numbers. All 12 docs that show a label use bold. "All doc types" means Tulis counted every doc, not only the guides.

Under the flag, **Your docs** shows the counts, and **Examples** lists real lines. Select an example to open it beside your page, then close its tab.

To learn what **Strong** and **Hint** mean, read [How Tulis decides what to flag](how-tulis-decides.md#strong-or-hint).

## Fix the page

1. In the side panel, select **Review all fixes (5)**. VS Code opens a preview with nothing ticked.
2. In the preview, select the checkbox beside **reset-an-access-token.md**. That ticks all five changes.

   ![A red arrow points to the checkbox beside the file name. Under it are five changes, each with its own checkbox, the old text, and the new text.](../images/review-all-fixes.png)

3. Select **Apply**. The status bar changes to **Tulis: 3 flags (3 strong)**.
4. In the page, find line 18, a note written as a paragraph:

   ```md
   **Note:** Jendela shows the new token only once.
   ```

5. Replace that line with these two lines:

   ```md
   > [!NOTE]
   > Jendela shows the new token only once.
   ```

6. Save the page with **Ctrl+S** (Mac: **Cmd+S**).

## Check again

Select **Validate** again. The status bar says **Tulis: 2 flags (2 strong)**.

You went from eight flags to two. Both are headings in title case, which you can change by hand. Tulis doesn't check again as you type, so select **Validate** after your edits.

## Next: try your own docs

Open your own docs repo in VS Code, open a page you're writing, and select **Validate**. Tulis learns from your main branch, needs at least 5 docs, and by default flags only the lines you changed. To see why it flags what it does, read [How Tulis decides what to flag](how-tulis-decides.md).
