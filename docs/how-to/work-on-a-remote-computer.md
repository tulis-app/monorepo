---
description: Use Tulis in VS Code over Remote SSH, in a dev container, or in WSL.
---

# Work on a remote computer

Use this when your docs are on another machine and you edit them through VS Code: over Remote SSH, in a dev container, or in WSL (Windows Subsystem for Linux). Tulis runs where your docs are, so it has to be installed there.

## In VS Code

1. Connect to the remote computer, container, or WSL.
2. Open the Extensions view with **Ctrl+Shift+X** (Mac: **Cmd+Shift+X**).
3. Search for this:

   ```text
   Tulis
   ```

4. Select the button that installs **Tulis** on the remote side.

If Tulis is installed only on your own computer, it does nothing in a remote window.

The remote side needs Git 2.25 or later. What Tulis learns is saved there too, inside your repo.

### Git blocks the folder

On a shared or remote machine, git can refuse a folder that another user owns. Tulis then says **Not checked: git blocks this folder, because another user owns it.**

1. In the message, select **Mark as Safe**.
2. In the list that VS Code opens, select the folder. Do this only if you trust the folder and who owns it.
3. Select **Validate** again.

### Tips for WSL

Keep your docs on the Linux disk, for example in your home folder, and open them in a WSL window. If you open a WSL folder from Windows through a `\\wsl.localhost` path, git refuses it until you mark it as safe.

## On the command line

Run Tulis in a terminal on the remote machine, in the container, or in WSL. Install it there, with Node.js 22.12 or later and Git 2.25 or later:

```bash
npm install --global @tulis-app/cli
```

Then [check a page](check-a-page.md) as usual. If Tulis says git blocks the folder, the message says what to run. Do it only if you trust the folder.
