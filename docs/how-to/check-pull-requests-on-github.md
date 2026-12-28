---
description: Add a GitHub Actions workflow that checks changed pages in each pull request and leaves notes.
---

# Check pull requests on GitHub

Use this so that every pull request gets checked, whether or not its writer runs Tulis. It uses CI (continuous integration), a service that runs commands for you when your repo changes; on GitHub it's called GitHub Actions.

You can't set this up from VS Code alone, but any editor can create the file.

## Add the workflow

1. In your repo, create this file:

   ```text
   .github/workflows/docs-style.yml
   ```

2. Paste this into it:

   ```yaml
   name: Docs style

   on: pull_request

   # Read-only: the notes are printed by the job, so nothing needs more.
   permissions:
     contents: read

   # A newer push to the same pull request cancels the older run.
   concurrency:
     group: docs-style-${{ github.event.pull_request.number }}
     cancel-in-progress: true

   defaults:
     run:
       shell: bash

   jobs:
     style:
       name: Check docs style
       runs-on: ubuntu-latest
       timeout-minutes: 10
       steps:
         - name: Set up Node
           uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0
           with:
             node-version: 22
             package-manager-cache: false
         # Before the checkout, so the install runs in an empty folder.
         - name: Install Tulis
           run: npm install --global @tulis-app/cli
         - name: Check out the pull request
           uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
           with:
             # The pushed commit, not a merge, so note lines match the page.
             ref: ${{ github.event.pull_request.head.sha }}
             # The full history: the house style is learned from main.
             fetch-depth: 0
             persist-credentials: false
         - name: Check the changed pages
           env:
             BASE_SHA: ${{ github.event.pull_request.base.sha }}
           run: |
             # A file, not a pipe, so that a git failure stops the step.
             list="$RUNNER_TEMP/changed-pages"
             git diff --name-only -z --diff-filter=d "$BASE_SHA...HEAD" -- \
               ':(glob)docs/**/*.md' ':(glob)docs/**/*.mdx' > "$list"

             # File names can hold spaces or new lines, so they end with NUL.
             pages=()
             while IFS= read -r -d '' page; do
               pages+=("$page")
             done < "$list"

             if [ "${#pages[@]}" -eq 0 ]; then
               echo "No docs pages changed."
               exit 0
             fi

             # "--" keeps a file name from being read as an option.
             tulis check --base "$BASE_SHA" --format github -- "${pages[@]}"
   ```

3. Commit the file and push it, the way you share your other changes.

`fetch-depth: 0` matters: Tulis learns your house style from the main branch and its history, and a normal checkout on GitHub brings only one commit.

## Change it for your repo

- **Docs folder:** replace `docs` in both patterns, `':(glob)docs/**/*.md'` and `':(glob)docs/**/*.mdx'`.
- **Main branch:** if your published docs aren't on `main`, set `prodBranch` in [your settings](../reference/settings.md) and commit them.
- **Tulis version:** the workflow installs the newest Tulis each time. To use the same version in every run, add `@` and its number after `@tulis-app/cli`.
- **Which pull requests:** to check only those that go into `main`, replace `on: pull_request` with this:

  ```yaml
  on:
    pull_request:
      branches: [main]
  ```

## Read the notes

Open the pull request and select the **Files changed** tab. Each note sits beside its line. A **Strong** flag is a warning, and a **Hint** is a notice.

![A page in the Files changed tab, with a red arrow pointing to a note under line 13. The note says that the house style is bold.](../images/github-note.png)

Here's one note as Tulis prints it in the job's log:

```text
::warning file=docs/guides/reset-an-access-token.md,line=13,col=4,endLine=13,endColumn=21,title=Tulis%3A UI label format (ui.format)::House style: Bold (12 of 12 docs)
```

The last line of the log counts them all:

```text
1 page: 1 checked, 8 flags (5 strong, 3 hints)
```

GitHub may show only about the first 10 notes of each kind on the pull request.

## Make flags fail the check

By default, flags never fail the check. It fails only when a step can't run. For Tulis, that's something like a mistake in a team file.

A changed page that is a link, is in a linked folder, or has unsafe characters in its name doesn't fail the check. Tulis skips it, checks the other pages, and adds a warning titled **Tulis: page not checked**. Look for that warning, because nothing on such a page has been checked.

To fail the check on **Strong** flags, add `--fail-on strong` to the last line of the workflow:

```bash
tulis check --base "$BASE_SHA" --fail-on strong --format github -- "${pages[@]}"
```

To fail on any flag, use `--fail-on hint` instead. Neither one fails the check for a page that Tulis skipped.

> [!IMPORTANT]
> Tulis uses the `.tulis` files in the pull request, so a pull request that changes them can also change what is flagged. Review changes to `.tulis` and to this workflow with care.

## If your job runs in a container

In a container, git can refuse the checked-out folder because another user owns it. The step then stops at its first git command, or Tulis says **Git blocks this folder, because another user owns it.** Add this as the first line of the last step's script, so that git trusts that one folder:

```bash
git config --global --add safe.directory "$GITHUB_WORKSPACE"
```

## Other CI systems

The same parts work elsewhere. Fetch the full history. Name the branch the change goes into with `--base`, in the form `origin/main`, because a CI copy of a repo often has no local `main`. The command exits with code 0, or 1 with `--fail-on`, or 2 when it can't run; see [Exit and error codes](../reference/exit-and-error-codes.md). To read the results with a script, use `--format json`, described in [JSON output](../reference/json-output.md).
