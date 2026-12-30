---
description: Find a Tulis message, see what it means, and what to do about it.
---

# Solve common problems

Search this page for the message you see. Headings leave out the final full stop, and numbers and names in them are examples.

## Setup and git

### Running scripts is disabled on this system

**Command line.** On Windows, PowerShell may refuse to run the script file that starts `tulis` or `npm`. Open Command Prompt and enter the commands there.

### Not a git repo. Run Tulis inside your docs repo

**Command line.** Tulis reads your docs through git. Open your docs repo in the terminal. In VS Code, the message is the next one.

### Not checked: this folder isn't a git repo

**VS Code.** Open the folder of your docs repo, then select **Validate** again.

### Not checked: git blocks this folder, because another user owns it

**VS Code.** Git won't read a folder that another user owns. If you trust it, select **Mark as Safe** in the message and pick the folder. See [Work on a remote computer](work-on-a-remote-computer.md).

### Git blocks this folder, because another user owns it

**Command line.** The message shows a `git config` command for that folder, or tells you to run `git status`. Run it only if you trust the folder and who owns it.

### Not checked: this repo has no branches yet. Commit your docs first

**VS Code.** A new repo has no saved version yet. Commit your docs, then check again.

### Not checked: can't find the main branch (tried origin/main and main)

**VS Code.** Your published docs aren't on a branch called `main`. Select **Choose Branch** in the message and pick the right one. It's saved in `.tulis/config.yaml`.

### Can't find your prod branch, main. Run git fetch origin main, or set prodBranch in .tulis/config.yaml

**Command line.** The same problem. Fetch the branch, or name your main branch in [your settings](../reference/settings.md):

```bash
git fetch origin main
```

### Can't tell which branch is prod. Set prodBranch in .tulis/config.yaml

**Command line, `tulis init`.** Create `.tulis/config.yaml` with your branch's name:

```yaml
version: 1
prodBranch: main
```

### Can't find the commit or branch "main". In a shallow clone, fetch it first

**Command line, `--base`.** The name isn't in your copy. CI copies often have no local `main`, so try `origin/main`. A shallow clone holds only part of the history. If the message says **--base takes a commit ID or branch name**, the name itself isn't a valid one.

### Not checked: Tulis needs Git 2.25 or later and couldn't use one

**VS Code.** Install or update [Git](https://git-scm.com), then restart VS Code.

### Tulis needs Git 2.25 or later and couldn't find it on this computer

**Command line.** Install [Git](https://git-scm.com), or set `TULIS_GIT` to the full path of the git program. A related message says which git program is too old or can't run, or that `TULIS_GIT` isn't the full path of one.

### Unexpected error: git log failed with exit code 128

**Command line.** Git itself stopped, and the message names the git command. Run `git status` in your repo and fix what it reports.

### Not checked: this folder was moved or deleted

**VS Code.** Open the folder again from where it is now.

### Can't open the current folder. It may have been moved or deleted

**Command line.** Change to a folder that exists. A related message, **Can't open the folder**, is about a folder you named for `tulis discover`.

### Not checked: open the folder this page is in first

**VS Code.** Tulis needs the whole folder, not one file. Open the folder that holds the page.

### Open a folder first

**VS Code.** A cache command needs an open folder.

### Open the folder this report is about first

**VS Code.** Open that folder, then open the report again.

### Tulis is paused until you trust this folder

**VS Code.** VS Code doesn't trust the folder yet. If you trust it, select the Tulis message in the status bar and then **Trust**.

### Tulis stopped working. Reload the window to start it again

**VS Code.** Run **Developer: Reload Window** from the Command Palette. If it happens again, run **Tulis: Show Log**.

### Not checked: something went wrong. See the Tulis log

**VS Code.** Select **Show Log** to see more.

### Unexpected error

**Command line.** Tulis didn't expect this problem. The text after the colon says what happened.

### Couldn't clear the cache. See the Tulis log

**VS Code.** Select **Show Log**. A file in the cache can be locked or blocked.

### Unexpected error: The cache could not be read or written

**Command line.** Check that you can write to the `.git` folder of your repo. Two related messages say the git folder could not be found, or that a part of the cache location is a link or not a real folder.

### No command "chek". Did you mean check?

**Command line.** Tulis didn't understand the command. Messages that start with **No command**, **No option**, **Which page?**, **Which folders?**, **Which check?**, or **Which pair?** say what's missing or wrong. So do those that say an option **needs a value** or a command **takes** something else. See [Commands](../reference/commands.md).

### Not rebuilt or Not saved: this folder isn't a git repo

**VS Code.** **Tulis: Rebuild Index** gives the same reasons as **Not checked**, starting with **Not rebuilt**. Saving a dismissal, a term, or an answer starts them with **Not saved**. Look up the rest of the message on this page.

## Team files

### Not checked: .tulis/config.yaml has a mistake on line 4

**VS Code.** Fix the line the message names. See [Settings](../reference/settings.md) or [Word groups](../reference/word-groups.md).

### Not checked: a file in .tulis needs fixing. Run "tulis index" in a terminal to see what's wrong

**VS Code.** Run the command to see the file and line:

```bash
tulis index
```

### Tulis can't use .tulis/config.yaml until you fix this

**Command line.** The lines below name each mistake. Fix them and run the command again.

### Not saved: your git user name isn't set

Dismissals are saved under your name. Set it:

```bash
git config --global user.name "Your Name"
```

### Not dismissed: your team chose this term

To skip one place, [add an ignore comment](dismiss-or-ignore-a-flag.md#ignore-one-passage). On the command line, the message also names the term.

### No check named "nope". Copy the name from a flag in tulis check

**Command line.** Use the ID at the end of a flag's first line, such as `ui.format`.

### Not saved: fix the problems above in .tulis/decisions/your-name.yaml first

**Command line.** Fix the file it names, then dismiss again. A similar message, starting **Not saved in**, gives the reason after the file name.

### Not saved: can't change your file in .tulis/decisions. Check it for mistakes

**VS Code.** Open the file and fix it.

### Not saved: can't change .tulis/variants.yaml

The word group file has a mistake or can't be written. Fix it, then answer again. The command line adds the reason.

### Not added: .tulis/variants.yaml already has the ID

**Command line.** Rename or remove the entry with that ID. In VS Code, the message is **Not saved: .tulis/variants.yaml already has a group with this ID.**

### No word pairs yet. Run tulis index first

**Command line.** Run `tulis index`, then `tulis variants`.

### No pair with the ID "nope". See the list: tulis variants

**Command line.** Copy the ID from the list.

### Not saved: this word pair is no longer suggested

**VS Code.** Your docs changed, so there's nothing to answer.

### tulis variants review needs a terminal. In a script, use accept or reject with an ID

Run `tulis variants review` in a terminal, or use `accept` and `reject`.

### Not saved: can't write .tulis/config.yaml

**Command line, `tulis init`.** The message gives the reason in brackets. In VS Code, it's **Not saved: couldn't change .tulis/config.yaml.** If it says **that branch no longer exists**, choose another branch.

### Couldn't tell if this was saved. Check .tulis/decisions

**VS Code.** Open the file named and see whether your change is there. The same applies to `.tulis/variants.yaml` and `.tulis/config.yaml`.

### Can't read the stats for this repo. They restart from zero the next time you use Tulis here

**Command line.** The counts file is damaged. There's nothing to fix.

### Saved by a newer Tulis. Upgrade to see them

**Command line.** Update Tulis.

### Can't use discovery-review.yaml

**Command line.** The review file can't be read or written; the rest of the message says why. A message ending **has problems:** lists mistakes by line.

## The page

### Not checked: not a Markdown page

Tulis checks `.md` and `.mdx` pages.

### Not checked: save the page first

**VS Code.** The page is new and not saved, or its file is missing. Save it, then select **Validate**.

### Not checked: outside your docs set

The settings `include` and `exclude` leave the page out, and by default so do files such as `README.md`. See [Settings](../reference/settings.md). On the command line, the message also names those two settings.

### Not checked: 2 MB, over the 1 MB limit (maxFileSize in .tulis/config.yaml)

The page is too large. Split it, or raise `maxFileSize`.

### Not checked: doesn't look like English

Tulis checks English pages only.

### Not checked: MDX error on line 8

The page isn't valid MDX. Fix the line. An HTML comment (`<!-- -->`) causes this in `.mdx`.

### Not checked: Markdown nested too deeply

Lists or quotes are nested too far. Flatten them.

### Not checked: can't be read

Tulis couldn't read the Markdown. Check the file.

### Not checked: took too long to read

The page is slow to read. Try again, or split it.

### Not checked: this took too long. Try again

**VS Code.** Select **Validate** again.

### Not checked: the page is a link or in a linked folder

**VS Code.** Open the real file.

**Command line, `tulis check`.** The message reads **Not checked: it's a link or in a linked folder.** Check the real file. Tulis still checks your other pages.

### Not checked: outside this repo

**VS Code.** Open a page inside your docs repo.

### Not checked: unsafe characters in its name

Rename the file. With `tulis check`, Tulis still checks your other pages.

### Can't find docs/index.md

**Command line.** The path you typed isn't there. Check it. Similar messages say the path **isn't a file** or **is outside this repo**. `tulis fix` also stops for a path that **is a link or in a linked folder** or has **unsafe characters in its name**.

### Open a Markdown or MDX page first, then run Validate

**VS Code.** Select a page's tab first.

### Run Validate first

**VS Code.** **Review All Fixes** and the flag commands work on a checked page.

### Not saved: docs/index.md changed during the check. Run it again

**Command line, `tulis fix`.** Something changed the page while Tulis worked. Run the command again.

### Not saved: docs/index.md isn't valid UTF-8, and saving would change it

**Command line, `tulis fix`.** Save the page as UTF-8, then run the command again.

## Results you didn't expect

### No flags on this page

Tulis found nothing that differs from your house style. It can also say **no flags on the lines you changed**: by default, only those lines are checked. See [Check a page](check-a-page.md).

### No automatic fixes on this page

None of the flags can be fixed for you. See [Fix a page](fix-a-page.md). The command line says **Nothing to fix.**

### Tulis needs at least 5 docs to learn conventions and found 4

**VS Code.** The command line says **Too few docs to learn from**. Publish more docs on your main branch, or lower `minDocs` in [your settings](../reference/settings.md).

### Not judged, your docs are split

Your docs don't agree enough for a convention, so Tulis doesn't flag it. To settle a word, [choose a term](choose-a-term.md).

### Shallow clone: past edits can't be used, so flags are less sure

A shallow clone holds only part of the history. The command line says **Note: shallow clone, so past edits weren't used.** To fetch the rest:

```bash
git fetch --unshallow
```

### Whole page checked

**Command line.** Tulis couldn't tell which lines you changed, so it checked every line. The rest of the line says why.

### Couldn't look for examples

**VS Code.** The flag still holds. **No examples found** and **Couldn't open this example** are about the same list.

### Opened the main branch's version, not your copy

**VS Code.** The example is from your published docs, which differ from your copy.

### No word groups found in your docs yet

**VS Code.** Your docs don't use any of the words Tulis groups. To add your own group, see [Choose a term](choose-a-term.md).
