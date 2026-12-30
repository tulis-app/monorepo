---
description: Check a practice page with Tulis in a terminal, fix it, and see the flags go down.
---

# Your first run on the command line

You'll check a new page against the house style of a small docs set, fix most of what Tulis finds, and check it again. It takes about 10 minutes.

You need:

- [Node.js](https://nodejs.org) 22.12 or later.
- [Git](https://git-scm.com) 2.25 or later.
- A text editor and a terminal, the app where you enter commands (Terminal on a Mac, Command Prompt on Windows).

The practice repo holds the docs of Jendela, a made-up file sharing service. A repo is a folder of files with its history, and a branch is one version of those files. The main branch has 12 published pages. The branch you'll use adds one page that drifts from the house style on purpose.

## Install Tulis

In a terminal, enter:

```bash
npm install --global @tulis-app/cli
```

> [!NOTE]
> On Windows, PowerShell may say **running scripts is disabled on this system**. If it does, open Command Prompt and enter the commands there.

## Get the practice docs

1. Copy the repo to your computer, which Git calls cloning:

   ```bash
   git clone https://github.com/tulis-app/demo-docs
   ```

2. Open the new folder:

   ```bash
   cd demo-docs
   ```

3. Switch to the branch with the new page:

   ```bash
   git switch reset-an-access-token
   ```

## See the house style

Show the report:

```bash
tulis report
```

The report includes this:

```text
...
13 conventions from 12 docs.

                                       House style               Share    Docs
  Headings
    Lower heading case                 Sentence case              100%      12
    Heading end punctuation            No punctuation             100%      12
    Page title case                    Sentence case              100%      11
  Procedures
...
  Wording
    Email                              email                      100%       8
    Login (verb)                       log in                     100%       5
...
```

**House style** is what your docs do. **Share** is how much of the time they do it, and **Docs** is how many docs do it that way.

## Check the new page

```bash
tulis check docs/guides/reset-an-access-token.md
```

Tulis finds eight flags: five strong and three hints. Here's one of them:

```text
docs/guides/reset-an-access-token.md
8 flags: 5 strong, 3 hints. New page, every line checked.
...
  Line 13   UI label format          Strong  ui.format
    You wrote    Quotes
    House style  Bold
    Used in      12 of 12 docs (all doc types)
    Examples     docs/guides/create-a-public-link.md:14  "Select **Share**."
                 docs/guides/restore-a-deleted-file.md:15  "Select **Arkib** in the sidebar."
...
```

- **You wrote** is what's on line 13: a label in quotes.
- **House style** is what your docs do instead: bold.
- **Used in** is the proof in numbers. All 12 docs that show a label use bold. "All doc types" means Tulis counted every doc, not only the guides.
- **Examples** are real lines you can open and read.

The last word on the line, `ui.format`, is Tulis's ID for this check. To learn what **Strong** and **Hint** mean, read [How Tulis decides what to flag](how-tulis-decides.md#strong-or-hint).

## Fix the page

1. Preview the automatic fixes:

   ```bash
   tulis fix docs/guides/reset-an-access-token.md
   ```

   Tulis shows five fixes and saves nothing. For example:

   ```text
   ...
     Line 13   - 2. Select "Settings".
               + 2. Select **Settings**.
   ...
   ```

2. Save the fixes:

   ```bash
   tulis fix docs/guides/reset-an-access-token.md --write
   ```

   ```text
   docs/guides/reset-an-access-token.md
   5 fixes saved. 3 flags need a person: tulis check docs/guides/reset-an-access-token.md
   ```

3. Open `docs/guides/reset-an-access-token.md` in your text editor. Line 18 is a note written as a paragraph:

   ```md
   **Note:** Jendela shows the new token only once.
   ```

4. Replace that line with these two lines, then save the file:

   ```md
   > [!NOTE]
   > Jendela shows the new token only once.
   ```

## Check again

```bash
tulis check docs/guides/reset-an-access-token.md
```

```text
docs/guides/reset-an-access-token.md
2 flags: 2 strong. New page, every line checked.

  Line 1    Page title case     Strong  heading.case.h1
    You wrote    Title case
    House style  Sentence case
    Used in      11 of 11 docs (all doc types)
...
```

You went from eight flags to two. Both are headings in title case, which you can change by hand in the same way.

## Next: try your own docs

Open a terminal in your own docs repo and run `tulis report`, then `tulis check` with the path of a page you're writing. Tulis learns from your main branch, needs at least 5 docs, and by default flags only the lines you changed. To see why it flags what it does, read [How Tulis decides what to flag](how-tulis-decides.md).
