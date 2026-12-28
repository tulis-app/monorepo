---
description: How Tulis learns your house style, and when it flags a passage as Strong or Hint.
---

# How Tulis decides what to flag

Tulis counts how your team writes, then compares your page with those counts.

## It reads your published docs

Tulis learns from the docs on your main branch, the version of your repo that holds your published docs. It looks for a branch called `main`, unless your team's settings name another. Your draft doesn't count until it's on that branch. When you check a published page, Tulis leaves its main branch copy out of the counts, unless you've moved or renamed the page.

If you cloned your repo from a server, Tulis reads the server's main branch as your computer last saw it. To get the latest docs first, run `git fetch`. Tulis doesn't do it for you.

## It counts each way of writing

For each thing it looks at, such as heading case or "email" and "e-mail", Tulis counts how often your docs use each way. By default, one way becomes a convention when it has at least 80% of the uses and appears in at least 5 docs. Otherwise Tulis flags nothing, unless your team has chosen a term.

Newer docs count more towards the 80%. By default, a doc that last changed 2 years before the latest change to your main branch counts half as much. If your computer has only part of the repo's history (a shallow clone), all docs count the same.

Tulis also suggests a common sentence pattern when yours is close to one that at least 5 docs use. For these suggestions, it always counts all your docs, and looks at how many use the pattern, not at the 80%.

## It compares like with like

A doc type is a kind of page, such as a guide or a reference page. Tulis usually takes it from the first folder inside your docs folder, or inside the repo if your settings don't name a docs folder. It counts only the docs of your page's type. When the page has no type, or the type has too few docs, it counts all your docs instead.

If the docs of one type don't agree, Tulis flags nothing, even when your docs as a whole agree. A term your team has chosen still counts.

## Strong or Hint

A flag is **Strong** when there's a lot of evidence behind it, and **Hint** when there's less. These things move it:

- How far above 80% the convention is.
- How many docs use it.
- Whether newer docs favour it more, or less.
- For word choices, what past edits show, when Tulis has read your repo's history.

Each time your team dismisses a flag, Tulis grows less sure of flags of the same kind. After five dismissals, Tulis stops showing that kind. A flag for a term your team chose is always **Strong**, and dismissals don't change it.

## It checks the lines you changed

By default, Tulis flags only the lines you've added or changed since your branch left the main branch. On a new or renamed page, that's every line. Tulis also checks every line when it can't compare your page with the main branch, or when too much has changed. Checks about the shape of a whole page, such as a missing intro, appear only when every line is checked.

## What Tulis never does

- It doesn't use AI.
- It has no opinion about which spelling is right. It comes with a list of words to compare, such as "email" and "e-mail", but your docs, or your team's choice, decide which one wins.
