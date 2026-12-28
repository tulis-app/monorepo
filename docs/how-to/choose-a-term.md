---
description: Tell Tulis which word your team uses, when your docs are split or you have made a decision.
---

# Choose a term

Choose a term when your docs are split between words, such as "email" and "e-mail", or when your team has decided on one. You can choose only between words that mean the same, not between a verb and a noun such as "log in" and "login".

## In VS Code

1. In the Command Palette (**Ctrl+Shift+P**, Mac: **Cmd+Shift+P**), run **Tulis: Choose a Term**.
2. Under **Choose a term: which words?**, select the words. For example, **email, e-mail** shows **8 docs, 0 docs**: how many docs use each one.

   ![The list of words, with a red arrow pointing to the entry for email and e-mail.](../images/choose-a-term.png)

3. Under **Which one should your docs use?**, select your word.

A message says **Term saved. Commit .tulis/variants.yaml to share.** Your team gets the choice when you commit that file.

You can also select **Choose a term** on an open flag in the side panel. Then you only select your word.

To remove your choice, run the command again, select the words, and select **Let Tulis count**.

## On the command line

No command chooses a term. Edit `.tulis/variants.yaml`, your team's file of word groups. Create it if it isn't there.

For a word group that comes with Tulis, give its `id` and the word you `preferred`:

```yaml
version: 1
groups:
  - id: email
    preferred: email
```

`tulis check` shows the `id` after `term.` on the flag's first line, so `term.email` gives `email`. Leave out an ending such as `.before-noun` or `.elsewhere`. For words that Tulis doesn't group yet, write your own group:

```yaml
version: 1
groups:
  - id: folder
    kind: synonym
    variants: ["folder", "directory"]
    preferred: folder
```

Here, `variants` lists the words in the group. For every field, see [Word groups](../reference/word-groups.md).

## What happens to flags

- Tulis flags the other words in the group, however many docs use them.
- These flags are always **Strong**, and say **chosen by your team**.
- You can't dismiss them. To allow one passage, [add an ignore comment](dismiss-or-ignore-a-flag.md#ignore-one-passage).

Some groups have a form with a hyphen, such as "real-time" and "real time". If you choose the hyphenated form, your choice applies only before a noun, as in "real-time view". Elsewhere, Tulis goes by what your docs do. If you choose another form, your choice applies everywhere.

## Remove a choice

Remove it when your docs follow it anyway, or when your team changes its mind. On the command line, `tulis report` shows **followed** next to a term that your docs now settle on their own.

In VS Code, use **Let Tulis count**, as above. By hand, delete the `preferred` line. If the entry then holds only an `id`, delete the whole entry. Either way, commit `.tulis/variants.yaml` so that your team gets the change.
