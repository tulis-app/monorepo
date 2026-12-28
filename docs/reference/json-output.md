---
description: Every field of the JSON that tulis commands print with the format json option.
---

# JSON output

JSON is a text format that scripts read. To print one JSON object, add `--format json` to a command. Every command can do this except `tulis variants review`.

```bash
tulis check docs/guides/reset-an-access-token.md --format json
```

`schemaVersion` is `1`. Adding a field keeps the number; removing or changing a field raises it. So read the fields you need and ignore others.

> [!NOTE]
> In Windows PowerShell 5.1, `>` saves a file as UTF-16. A script that expects UTF-8 can't read it.

## Shared fields

| Field           | Type            | Meaning                                    |
| --------------- | --------------- | ------------------------------------------ |
| `schemaVersion` | number          | The format version                         |
| `tulisVersion`  | string          | The version of Tulis                       |
| `command`       | string or null  | The command, such as `check`               |
| `elapsedMs`     | number          | How long the command took, in milliseconds |
| `warnings`      | list of strings | Warnings about the run                     |

When a command exits with code 2, the object has no result fields. It has `error`, with `code` (see [Exit and error codes](exit-and-error-codes.md)) and `message`. It has no `elapsedMs`.

## `check`

| Field          | Type           | Meaning                                                       |
| -------------- | -------------- | ------------------------------------------------------------- |
| `prodBranch`   | string         | Your main branch                                              |
| `prodRef`      | string         | The branch Tulis read, such as `origin/main`                  |
| `prodCommit`   | string         | The commit it read                                            |
| `base`         | string or null | The commit `--base` named                                     |
| `scope`        | string         | `changed` or `file`                                           |
| `failOn`       | string         | `none`, `strong`, or `hint`                                   |
| `failed`       | boolean        | True when the run exits with code 1                           |
| `docsCompared` | number         | The docs the counts come from                                 |
| `pages`        | list           | One entry for each page                                       |
| `totals`       | object         | `pages`, `pagesChecked`, `flags`, `strong`, `hint`, `fixable` |

Each entry of `pages`:

| Field               | Type           | Meaning                                                                                                                                                                                     |
| ------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `file`              | string         | The page's path                                                                                                                                                                             |
| `checked`           | boolean        | Whether it was checked                                                                                                                                                                      |
| `linesChecked`      | string         | `changed`, `new-file`, or `whole-page`. Left out if not checked                                                                                                                             |
| `wholePageReason`   | string         | Only when the whole page was checked because changed lines couldn't be found: `no-head`, `no-merge-base`, `base-not-a-file`, `base-too-large`, `base-missing-object`, or `too-many-changes` |
| `notChecked`        | object         | Only when not checked: `reason` (`not-markdown`, `not-in-docs-set`, `too-large`, `skipped`, `link`, `bad-name`) and `message`                                                               |
| `warnings`          | list           | Warnings about the page                                                                                                                                                                     |
| `docType`           | string or null | The page's doc type                                                                                                                                                                         |
| `flags`             | list           | The flags, in page order                                                                                                                                                                    |
| `noClearConvention` | list           | Checks where your docs are split: `checkId`, `name`, `lines`, `counts`, and `values` (`value`, `text`, `docs`)                                                                              |
| `totals`            | object         | `flags`, `strong`, `hint`, `fixable`                                                                                                                                                        |

Each entry of `flags`:

| Field          | Type           | Meaning                                                                                            |
| -------------- | -------------- | -------------------------------------------------------------------------------------------------- |
| `file`         | string         | The page's path                                                                                    |
| `range`        | object         | `start` and `end`, each with `line` and `col`, counted from 1                                      |
| `checkId`      | string         | The check's ID                                                                                     |
| `name`         | string         | Its name                                                                                           |
| `found`        | string         | What you wrote, as a value                                                                         |
| `expected`     | string         | Your house style, as a value                                                                       |
| `foundText`    | string         | `found` in words                                                                                   |
| `expectedText` | string         | `expected` in words                                                                                |
| `teamChoice`   | string or null | The word your team chose                                                                           |
| `level`        | string         | `strong` or `hint`                                                                                 |
| `confidence`   | number         | From 0 to 1                                                                                        |
| `dismissals`   | number         | Times your team dismissed this check                                                               |
| `suggestion`   | string         | A replacement, when there is one; otherwise left out                                               |
| `counts`       | object         | Docs for each value                                                                                |
| `countsFrom`   | object         | `kind`: `doc-type` with `docType`, or `repo`, which has a `reason` except for sentence suggestions |
| `evidence`     | list           | Example lines: `file`, `line`, `text`                                                              |
| `fixable`      | boolean        | Whether `tulis fix` can fix it                                                                     |
| `historyFix`   | object or null | A change past edits show: `from`, `to`, `commits`                                                  |

A shortened example:

```json
{
  "schemaVersion": 1,
...
  "failOn": "none",
  "failed": false,
  "warnings": [],
  "pages": [
    {
      "file": "docs/guides/reset-an-access-token.md",
      "checked": true,
      "linesChecked": "new-file",
      "warnings": [],
      "flags": [
        {
          "file": "docs/guides/reset-an-access-token.md",
...
          "checkId": "heading.case.h1",
          "name": "Page title case",
          "found": "title",
          "expected": "sentence",
          "teamChoice": null,
          "confidence": 0.78,
          "level": "strong",
...
```

## `fix`

`prodBranch`, `prodRef`, `prodCommit`, and `file` as above, then:

| Field                             | Type                    | Meaning                                                                                                                    |
| --------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `checked`, `notChecked`           | boolean, object or null | As in `check`, but never `link` or `bad-name`: those are errors                                                            |
| `linesChecked`, `wholePageReason` | string or null          | As in `check`                                                                                                              |
| `docType`                         | string or null          | The page's doc type                                                                                                        |
| `scope`                           | string                  | `changed` or `file`                                                                                                        |
| `write`, `saved`                  | boolean                 | Whether you asked to save, and whether it saved                                                                            |
| `fixed`, `left`                   | number                  | Flags fixed, and flags left for you                                                                                        |
| `fixes`                           | list                    | `checkId`, `name`, `range`, and `edits` (`range`, `oldText`, `newText`)                                                    |
| `insideRewrite`                   | list                    | Flags a sentence suggestion already covers                                                                                 |
| `notFixed`                        | list                    | `checkId`, `name`, `range`, and `reason`: `no-automatic-fix`, `overlaps-another-fix`, `cannot-place`, or `already-written` |

## `report`

It has `kind` (`house-style-report`) as well as the shared fields. In `report`, `index`, and `init`, `prodRef` is the full Git name, such as `refs/remotes/origin/main`.

| Field                                                   | Meaning                                                                                                                                          |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `prodBranch`, `prodRef`, `prodCommit`, `prodCommitDate` | What Tulis read                                                                                                                                  |
| `settings`                                              | `threshold`, `minDocs`, `docTypeMinDocs`, `frontmatterKey`                                                                                       |
| `recency`                                               | `kind` `weighted` with `halfLifeDays` and `complete`, or `equal` with `reason`                                                                   |
| `totals`                                                | `listedDocs`, `analysedDocs`, `skipped`, `nonEnglish`, `tooLarge`, `missing`, `untypedDocs`                                                      |
| `tooFewDocs`                                            | null, or `found` and `needed`                                                                                                                    |
| `conventionCount`                                       | The number of conventions                                                                                                                        |
| `evidenceUnavailableDocs`                               | Docs that couldn't be used for examples                                                                                                          |
| `teamTerms`                                             | `groupId`, `term`, `settled`, `places` (`dimension`, `termDocs`, `docs`)                                                                         |
| `repo`                                                  | `docs`, `dimensions`, `commonSections`                                                                                                           |
| `docTypes`                                              | `type`, `docs`, `assignedBy` (`frontmatter`, `folder`, and `rules` with `rule`, `include`, `docs`), `ownCounts`, `differences`, `commonSections` |

A dimension is one check: `dimension` (its ID), `name`, `status` (`convention`, `no-clear-convention`, or `too-few-docs`), `reportOnly`, `winner`, `teamChoice`, `totalObservations`, `docs`, `values` (`value`, `text`, `observations`, `docs`, `share`, `evidence` with `file` and `line`), `otherValues`, and `otherObservations`. A common section has `name`, `displayName`, `docs`, and `share`.

## `dismiss`

| Field        | Meaning                             |
| ------------ | ----------------------------------- |
| `status`     | `saved`                             |
| `checkId`    | The check's ID                      |
| `name`       | Its name                            |
| `dismissals` | Your team's total                   |
| `hidesAt`    | The total that hides the check, `5` |
| `hidden`     | Whether it's hidden now             |
| `file`       | The file it was saved in            |

## `variants`

`variants` has `status` (`found`, `none`, or `not-looked`), `overLimit`, and `pairs`. A pair has `id`, `words`, `templates` (`templatePairs`, `docs`, `examples` with `first` and `second`), and `history` ([past edits](#past-edits)). `templates` and `history` can be null.

`variants accept` has `status` (`accepted`), `pair`, `group` (`id`, `kind`, `source`, and `variants`, or `noun` and `verb`), `switchedOff`, and `file`.

`variants reject` has `status` (`rejected` or `already-rejected`), `pair`, and `file`.

## `discover`

| Field              | Meaning                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------- |
| `reviewFile`       | The review file                                                                                                 |
| `kept`, `notFound` | Earlier decisions kept, and those with no match                                                                 |
| `undecided`        | Whether a group has no decision                                                                                 |
| `repos`            | `name`, `prodCommit`, `docsListed`, `docsCounted`, `skipped`, `skippedByReason` (`reason`, `docs`), `truncated` |
| `groups`           | `key`, `id`, `kind`, `uses`, `reposUsing`, `reposWithVariation`, `spellings`, `decision`                        |
| `notFoundGroups`   | `key`, `id`, `decision`                                                                                         |

Each spelling has `spelling`, `repos` (`repo`, `uses`, `docs`, `examples` with `file`, `line`, `column`, `text`), and `forms`. A `decision` is null, or has `decision`, `id`, `kind`, and the group's words.

## `index`

| Field                                                   | Meaning                                                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `prodBranch`, `prodRef`, `prodCommit`, `prodCommitDate` | What Tulis read                                                                                                    |
| `freshness`                                             | `unchanged`, `incremental`, or `full`                                                                              |
| `cacheRebuilt`, `prunedFiles`                           | Whether the cache was started again, and old files removed (or null)                                               |
| `docs`                                                  | `listed`, `uniqueContents`, `analysed`, `fromCache`, `sameContent`, `skipped`, `nonEnglish`, `tooLarge`, `missing` |
| `docTypes`, `untypedDocs`                               | Docs by type (`type`, `docs`), and docs without one                                                                |
| `skippedDocs`                                           | `file`, `reason`, `message`, `line`, `column`, `size`                                                              |
| `otherWarnings`, `moreWarnings`                         | Other problems (`kind`, `file`, `extractorId`, `problem`, `count`), and how many aren't listed                     |
| `history`                                               | `status` `read`, `skipped` (with `reason`), or `failed` (with `message`)                                           |
| `suggestedPairs`                                        | `status` `saved` with `count` and `overLimit`, or `failed` with `message`                                          |

When `history.status` is `read`, it also has `continued`, `commitsListed`, `reachedLimit`, `groupSwaps`, `otherPairs`, and `evidence` (`groups`, `pairs`, `pairsOverLimit`, `inCode`, `inMarkup`). Each entry of `groups` has `groupId`, each entry of `pairs` has `words`, and both have the fields for [past edits](#past-edits).

## `stats`

`status` (`found` or `none`), `firstDay`, `lastDay`, `daysUsed`, `checkRuns`, `pagesChecked`, `pagesWithoutFlags`, `fixPreviews`, `fixesSaved`, `pairsAccepted`, `pairsRejected`, `lastIndex` (`elapsedMs`, `docs`), `checks` (`checkId`, `name`, `strong`, `hint`, `fixed`, `dismissed`), `teamGroups`, and `teamFileWarnings`. With `none`, the counts are null and `checks` is empty.

## `init`

`status` (`written` or `already-present`), `configFile`, and `setup`, which is null when the file was already there. `setup` has `prodBranch`, `prodRef`, `prodCommit`, `docsFolder`, `docs`, `leftOut`, `leftOutMostly` (`folder`, `all`), and `docTypes` (`from`: `frontmatter`, `folders`, or `none`; `key`; `types`, each with `type` and `docs`).

## `clean`

`removed` (`cache`, `stats`), `statsKept`, and `all`.

## Past edits

`variants` and `index` describe the edits that swapped one word for another in the same way:

| Field        | Type   | Meaning                                                              |
| ------------ | ------ | -------------------------------------------------------------------- |
| `commits`    | number | Commits with such an edit                                            |
| `directions` | list   | `from`, `to`, `swaps`, `commits`, and `newestDate` (a date, or null) |
| `examples`   | list   | `commit`, `file`, `line`                                             |
