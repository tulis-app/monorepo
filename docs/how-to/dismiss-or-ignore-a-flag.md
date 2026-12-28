---
description: Dismiss a kind of flag that is wrong for your docs, or ignore one passage on purpose.
---

# Dismiss or ignore a flag

Use one of these when a flag is wrong, or when you break the house style on purpose.

| If                                         | Then                  |
| ------------------------------------------ | --------------------- |
| This kind of flag is wrong for your docs   | Dismiss it            |
| This one passage is a deliberate exception | Add an ignore comment |

## Dismiss a flag

Dismissing counts against one kind of flag, for your whole team. Each dismissal makes Tulis less sure of that kind. After five dismissals in total, Tulis stops showing that kind on every page. Two dismissals from the same person count as two.

You can't dismiss a flag for a term your team chose. Use an ignore comment instead.

Tulis saves your dismissals under your Git user name. If you haven't set one, enter this with your own name:

```bash
git config --global user.name "Your Name"
```

### In VS Code

1. To check the page, select **Validate**.
2. In the status bar, select the Tulis count. The side panel opens.
3. Select the flag.
4. Select **Dismiss**. Flags of that kind leave this page at once, and a message confirms it.

   ![An open flag in the side panel, with a red arrow pointing to the Dismiss button.](../images/dismiss-button.png)

They stay hidden on this page until you close it. Everywhere else, Tulis keeps showing them until your team reaches five dismissals.

### On the command line

Name the kind of flag. It's the last word on the flag's first line in `tulis check`, such as `ui.format`:

```bash
tulis dismiss ui.format
```

```text
Dismissed UI label format (ui.format)

  Team total  1. At 5, these flags are hidden.
  Saved in    .tulis/decisions/aina-writer.yaml. Commit it to share.
```

Unlike VS Code, the command line hides nothing yet. `tulis check` keeps showing these flags until the team total reaches five, but a **Strong** flag can become a **Hint** before then.

## Share your dismissals

Your dismissals are in a file with your name in `.tulis/decisions`, inside your repo. Your team gets them when you commit that folder and share the commit the way you share your other changes. A commit is a saved version in Git.

Enter these commands in the top folder of your repo:

1. Add the folder:

   ```bash
   git add .tulis/decisions
   ```

2. Commit it:

   ```bash
   git commit -m "Dismiss a Tulis flag" -- .tulis/decisions
   ```

## Undo a dismissal

There's no undo button or command. Open your file in `.tulis/decisions`. Each kind of flag has an entry like this:

```yaml
dismissals:
  - check: ui.format
    count: 1
    last: "2026-12-28"
```

Lower the number after `count` by one, or delete the three lines of the entry if the number is 1. Save the file. If you've already shared it, commit this change too.

In VS Code, a page where you dismissed the flag keeps hiding it until you close the page. Open it again, then select **Validate**.

## Ignore one passage

An ignore comment tells Tulis to skip the next block, such as a paragraph, a list, or a table. Readers don't see it on the published page. Put it on its own line, above the block. Tulis also leaves the ignored block out when it learns your house style.

In a `.md` page:

```md
<!-- tulis-ignore -->
```

In an `.mdx` page:

```md
{/* tulis-ignore */}
```

To skip one kind of flag only, add its name. You can add your reason after a colon:

```md
<!-- tulis-ignore term.login.verb: quoting the button -->
```

For longer passages and the full rules, see [Ignore comments](../reference/ignore-comments.md).
