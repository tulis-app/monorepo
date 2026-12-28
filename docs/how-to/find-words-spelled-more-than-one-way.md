---
description: List the words your docs write joined, hyphenated, or spaced, with examples of each.
---

# Find words spelled more than one way

Use `tulis discover` to tidy your terms: it lists words your docs write in more than one way, such as "drop-down" and "dropdown". It reads your published docs.

## In VS Code

VS Code can't do this. Use the command line.

## On the command line

1. In your docs repo, enter:

   ```bash
   tulis discover .
   ```

   The dot means the repo you're in. To compare several repos, list their folders.

   ```text
   3 word groups spelled more than one way, in 1 repo

     Read      my-docs, 12 docs
     Saved in  discovery-review.yaml
     Next      write accept or reject for each group in that file
   ```

2. Open `discovery-review.yaml`. Each entry shows the spellings, how often each is used, and example lines.
3. Optional: after `decision:`, write `accept` or `reject`.

To save the file under another name, use `--out`:

```bash
tulis discover . --out terms-review.yaml
```

To be listed, a word needs at least two spellings that are each used 3 times or more, in 2 or more docs. Words of fewer than 4 letters are left out.

## Use what you found

Nothing happens automatically. Tulis doesn't read your decisions when it checks a page. It only keeps them in the file the next time you run `tulis discover`.

To make Tulis check a group, copy its `id`, `kind`, and words into `.tulis/variants.yaml`:

```yaml
version: 1
groups:
  - id: whiteboard
    kind: synonym
    variants: ["whiteboard", "white board"]
```

To settle which spelling your team uses, [choose a term](choose-a-term.md). Many common words, such as "drop-down", are in groups that come with Tulis, so it already checks them.
