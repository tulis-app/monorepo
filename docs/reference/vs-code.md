---
description: Every Tulis command, setting, message, and colour in VS Code.
---

# VS Code

Tulis needs VS Code 1.107 or later, and Git 2.25 or later. It works on Markdown and MDX pages in a Git repo, in a folder you trust.

## Commands

To find these commands, open the Command Palette and enter `Tulis`. A page means a Markdown or MDX page.

| Command                            | What it does                              | When you can use it |
| ---------------------------------- | ----------------------------------------- | ------------------- |
| **Tulis: Show Log**                | Opens the Tulis log                       | Always              |
| **Tulis: Validate**                | Checks the page                           | On a page           |
| **Tulis: Next Drift**              | Moves to the next flag                    | On a page           |
| **Tulis: Previous Drift**          | Moves to the previous flag                | On a page           |
| **Tulis: Show Flags**              | Opens the side panel                      | Always              |
| **Tulis: Review All Fixes**        | Previews every fix for a checked page     | On a page           |
| **Tulis: Choose a Term**           | Sets the word your team uses              | In a trusted folder |
| **Tulis: Rebuild Index**           | Reads your published docs again           | In a trusted folder |
| **Tulis: Clear Cache**             | Deletes what Tulis learned about the repo | In a trusted folder |
| **Tulis: Open House Style Report** | Opens the report                          | In a trusted folder |

Commands marked **On a page** also need a trusted folder. Tulis adds no keyboard shortcuts of its own.

## Settings

| Setting                | Default | When turned on                                       |
| ---------------------- | ------- | ---------------------------------------------------- |
| `tulis.checkWholePage` | Off     | Flags the whole page, not only the lines you changed |
| `tulis.showInProblems` | Off     | Also lists flags in the Problems panel               |

Settings your team shares are in `.tulis/config.yaml`. See [Settings](settings.md).

## Where Tulis shows things

| Place             | What you see                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------ |
| Editor, top right | The **Validate** icon on a page, in a trusted folder                                             |
| The page          | A shaded background for strong flags and a dotted underline for hints                            |
| Scroll bar        | A mark for each flagged place                                                                    |
| Hover             | The check, **Strong** or **Hint**, **You wrote**, **House style** or **Suggestion**, **Used in** |
| Lightbulb         | A fix that starts with **Tulis:**                                                                |
| Side panel        | The page's flags, fixes, evidence, and [suggested word pairs](../how-to/review-word-pairs.md)    |
| Activity Bar      | The Tulis icon, with the number of flags once the side panel has been opened                     |
| Status bar        | The result of the check                                                                          |
| Problems panel    | The flags, if `tulis.showInProblems` is on                                                       |
| Notifications     | Messages about a page or folder                                                                  |
| Editor tab        | The house style report, or a read-only copy of an example page from your main branch             |
| Output panel      | The **Tulis** log                                                                                |

A hover also says **No automatic fix** when there's none, and can link to **Show evidence**.

## Side panel

To open a flag, select it. To move through the list, use the arrow keys, **Home**, and **End**.

| Part                     | What it does                                                                |
| ------------------------ | --------------------------------------------------------------------------- |
| **Review all fixes**     | Previews every fix                                                          |
| **Apply**                | Makes this flag's fix                                                       |
| **Dismiss**              | [Dismisses this kind of flag](../how-to/dismiss-or-ignore-a-flag.md)        |
| **Choose a term**        | [Sets the word your team uses](../how-to/choose-a-term.md)                  |
| **Your docs**            | How often your docs write it each way                                       |
| **Examples**             | Lines from your docs                                                        |
| **Suggested word pairs** | [Words that may mean the same in your docs](../how-to/review-word-pairs.md) |

## Status bar messages

`N`, `S`, and `H` stand for numbers. To open the side panel, select a Tulis result.

| Message                                           | Meaning                                                   |
| ------------------------------------------------- | --------------------------------------------------------- |
| **Tulis is paused until you trust this folder**   | To choose whether to trust the folder, select the message |
| **Tulis: learning your house style...**           | Tulis is reading your published docs                      |
| **Tulis: learning your house style (N / N docs)** | The same, with progress                                   |
| **Tulis: checking...**                            | The check is running                                      |
| **Tulis: N flags (S strong, H hints)**            | The flags on the page                                     |
| **Tulis: no flags left**                          | The flags Tulis found are gone                            |
| **Tulis: no flags on the lines you changed**      | Nothing to flag on your changes                           |
| **Tulis: no flags on this page**                  | Nothing to flag on the whole page                         |

With one flag or hint, the message uses the singular. It leaves out strong flags or hints when there are none.

## Colours

| Colour name             | Colours                                       | Light       | Dark        | High contrast dark | High contrast light |
| ----------------------- | --------------------------------------------- | ----------- | ----------- | ------------------ | ------------------- |
| `tulis.driftBackground` | The background of strong flags                | `#5B6B8C26` | `#9FB0D633` | `#9FB0D64D`        | `#3B4F7A33`         |
| `tulis.hintBorder`      | The underline of hints, and scroll bar marks  | `#5B6B8C`   | `#9FB0D6`   | `#FFFFFF`          | `#1F2A44`           |
| `tulis.driftBorder`     | The border of strong flags, for high contrast | `#00000000` | `#00000000` | `#FFFFFF`          | `#1F2A44`           |

To change a colour, use VS Code's own setting:

1. In the Command Palette, run **Preferences: Open User Settings (JSON)**.
2. Add this inside the outer braces, with your own colours:

   ```json
   "workbench.colorCustomizations": {
     "tulis.driftBackground": "#FFD70033",
     "tulis.hintBorder": "#B85C00"
   }
   ```

3. Save the file.

If the file has other settings, put a comma after the one above. If it already has `workbench.colorCustomizations`, add the two colour lines inside it. The last two digits of `#FFD70033` make the colour see-through, so the text stays readable.
