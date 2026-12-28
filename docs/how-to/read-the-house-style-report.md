---
description: Open the house style report, read its tables, and save a copy to share.
---

# Read the house style report

Read the report to see what Tulis has learned from your published docs, with proof. It's useful before you [set up Tulis for your team](set-up-tulis-for-your-team.md), or when a flag surprises you.

## In VS Code

In the Command Palette (**Ctrl+Shift+P**, Mac: **Cmd+Shift+P**), run **Tulis: Open House Style Report**. You can also select the book icon at the top of the Tulis side panel.

![The top of the Tulis side panel, with a red arrow pointing to the book icon.](../images/report-icon.png)

To see the line behind a number, select a link in the **Examples** column.

You can't save the report from VS Code. To save it, use the command line.

## On the command line

### See the summary

```bash
tulis report
```

The summary lists up to five conventions in each group.

### See the full report

```bash
tulis report --format markdown
```

### Save it to a file

Enter this in the top folder of your repo, so that the links in the report work:

```bash
tulis report --format markdown > house-style.md
```

If you use PowerShell on Windows, enter this instead. Some versions of PowerShell save the file in a format that other tools can't read:

```powershell
cmd /c "tulis report --format markdown > house-style.md"
```

Both create `house-style.md`. If you commit the file, keep it outside your docs set (the files Tulis reads), so that Tulis doesn't learn from its own report.

## Read the tables

The full report has a table for each group, such as **Headings** or **Procedures**.

| Column               | What it shows                                                        |
| -------------------- | -------------------------------------------------------------------- |
| **What**             | The thing Tulis looked at                                            |
| **Your house style** | What your docs do                                                    |
| **Share**            | How much of the time they do it, with newer docs counting more       |
| **Uses**             | The times your docs do it that way, out of all the times it comes up |
| **Docs**             | The docs that do it that way                                         |
| **Examples**         | Links to lines in your docs                                          |

**No clear style** means your docs as a whole don't agree enough for a convention. The row shows the two most common ways and their shares. Tulis flags nothing for it, unless the docs of one type do agree. To settle a word, [choose a term](choose-a-term.md). Terms your team has chosen are in a list of their own, under **Terminology**.

A line under the tables can say that Tulis left out some checks because too few docs use them. A check is one thing Tulis looks at.

The top of the report says which branch and commit (saved version) Tulis learned from. It calls your main branch your **prod branch**.

## Doc types

A doc type is a kind of page, such as a guide. The **Doc types** table lists each type and how Tulis knew it. By default, a type with fewer than 5 docs is compared with all your docs. A type with enough docs can also show where it differs from the rest.

A line under the table says how many docs have no doc type. They still count in your overall style.

**Common sections** lists headings that many of your docs share. Tulis never flags a page for leaving one out.

## What isn't counted

Tulis reads only your docs set. By default that leaves out files such as `README.md` and `CHANGELOG.md`, and folders of translations. To change it, see [Settings](../reference/settings.md).

The section called **Docs Tulis didn't count** lists what Tulis skipped, such as pages that aren't in English.
