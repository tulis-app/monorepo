---
description: Make Tulis learn your docs again, clear what it saved, or remove it from your computer.
---

# Clear the cache or uninstall

Clear the cache (what Tulis saved about your docs) if results look out of date or wrong. Uninstall Tulis when you no longer want it.

## In VS Code

### Learn your docs again

In the Command Palette (**Ctrl+Shift+P**, Mac: **Cmd+Shift+P**), run **Tulis: Rebuild Index**. Tulis clears its cache and reads your published docs again, then says how many conventions it learned.

### Clear the cache only

In the Command Palette, run **Tulis: Clear Cache**. Tulis learns your docs again the next time you select **Validate**. Your counts stay.

### Uninstall the extension

1. Open the Extensions view with **Ctrl+Shift+X** (Mac: **Cmd+Shift+X**).
2. Select **Tulis**.
3. Select **Uninstall**.

## On the command line

### Read your docs again

```bash
tulis index
```

### Clear the cache

```bash
tulis clean
```

This keeps your counts.

### Clear everything Tulis saved in the repo

```bash
tulis clean --all
```

### Uninstall the command line tool

Run `tulis clean --all` in each repo first, then:

```bash
npm uninstall --global @tulis-app/cli
```

## What stays

Your team's `.tulis` folder and any review file from `tulis discover` stay. If you only used VS Code, the folder that holds Tulis's saved data stays too. [Privacy](../../PRIVACY.md) says where everything is and how to delete it.
