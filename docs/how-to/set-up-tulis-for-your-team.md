---
description: Save your main branch, docs folder, and doc types in files your whole team shares.
---

# Set up Tulis for your team

Set up Tulis when your team wants the same results from the same settings. You don't have to: if your published docs are on a branch called `main`, Tulis works without any of this.

## In VS Code

VS Code has no setup command. If your published docs aren't on a branch called `main`, you can choose the branch when Tulis asks:

1. In the message that says Tulis **can't find the main branch**, select **Choose Branch**.
2. Under **Which branch holds your published docs?**, select the branch. A branch is one version of the files in your repo.

Tulis saves your choice in `.tulis/config.yaml` and checks the page again. To create the other settings, use the command line, or edit that file.

## On the command line

### Create the settings file

In your docs repo, enter:

```bash
tulis init
```

Tulis looks at your repo and writes `.tulis/config.yaml`. For example:

```text
Saved .tulis/config.yaml

  Prod branch   main
  Docs folder   docs/guides (20 pages)
  Left out      1 page, in docs/admin
  Doc types     none found

Wrong? Edit .tulis/config.yaml. Next: tulis report
```

Tulis looks for these things:

- **Prod branch**, its name for your main branch: the server's default branch, `main`, `master`, or your only branch.
- **Docs folder**: a folder called `docs`, `doc`, or `documentation` that holds at least half your pages. If nearly all of them are in one folder inside it, Tulis picks that one.
- **Doc types**, the kinds of page: from a field at the top of your pages such as `type`, or from folder names.

Before you share the file, check two lines:

- **Prod branch** must be the branch that holds your published docs. If it isn't, change `prodBranch` in the file.
- **Docs folder** must hold all your docs, and the ones you'll add later. In the example, it's too narrow: Tulis leaves out `docs/admin`, and any new folder in `docs`. The next section shows how to widen it.

If `.tulis/config.yaml` already exists, `tulis init` changes nothing.

### Choose what Tulis reads

Open `.tulis/config.yaml`. List the files to read under `include`, and the files to leave out under `exclude`. This example reads everything in `docs` except an archive:

```yaml
version: 1
prodBranch: main
include:
  - "docs/**/*.md"
  - "docs/**/*.mdx"
exclude:
  - "docs/archive/**"
```

### Set doc types

By default, the folder a page is in gives its type. To use a field at the top of each page, or your own folder patterns, add `docTypes`:

```yaml
version: 1
docTypes:
  frontmatterKey: type
  rules:
    - type: reference
      include:
        - "docs/api/**"
```

A page's field wins over a rule, and a rule wins over the folder name. For every setting, see [Settings](../reference/settings.md).

## Share the settings

Your team gets the settings when you commit the `.tulis` folder and share the commit the way you share your other changes. A commit is a saved version in Git.

Enter these commands in the top folder of your repo:

1. Add the folder:

   ```bash
   git add .tulis
   ```

2. Commit it:

   ```bash
   git commit -m "Add Tulis settings" -- .tulis
   ```
