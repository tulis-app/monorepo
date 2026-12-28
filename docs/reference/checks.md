---
description: Every check Tulis makes, with its name, ID, values, and whether it has an automatic fix.
---

# Checks

A check is one thing Tulis looks at. Its ID is what you use in `tulis dismiss` and in [ignore comments](ignore-comments.md). Names and values are written as Tulis shows them.

A check flags something only when your docs have a convention for it, or your team has chosen a term. Common sentence patterns work differently. See [How Tulis decides what to flag](../learn/how-tulis-decides.md).

## Terminology

`<group>` is the ID of a [word group](word-groups.md). In the name, `<Group>` is that ID with a capital letter and spaces.

| Name                                   | ID                         | Looks at                                    | Values            | Fix |
| -------------------------------------- | -------------------------- | ------------------------------------------- | ----------------- | --- |
| **Wording: `<Group>`**                 | `term.<group>`             | Words that mean the same                    | The group's words | Yes |
| **Wording: `<Group>` (before a noun)** | `term.<group>.before-noun` | Words with a hyphenated form, before a noun | The group's words | Yes |
| **Wording: `<Group>` (elsewhere)**     | `term.<group>.elsewhere`   | The same words in other places              | The group's words | Yes |
| **Wording: `<Group>` (verb)**          | `term.<group>.verb`        | A verb and noun pair, used as a verb        | The group's words | Yes |
| **Wording: `<Group>` (noun)**          | `term.<group>.noun`        | A verb and noun pair, used as a noun        | The group's words | Yes |

## Phrasing

| Name                        | ID                        | Looks at                                    | Values                      | Fix |
| --------------------------- | ------------------------- | ------------------------------------------- | --------------------------- | --- |
| **Purpose clause position** | `phrasing.purpose-clause` | Where a sentence says what an action is for | Purpose first, Purpose last | No  |

## Headings

| Name                        | ID                    | Looks at                            | Values                        | Fix |
| --------------------------- | --------------------- | ----------------------------------- | ----------------------------- | --- |
| **Page title case**         | `heading.case.h1`     | Capitals in the page title          | Sentence case, Title case     | No  |
| **Lower heading case**      | `heading.case.h2plus` | Capitals in other headings          | Sentence case, Title case     | No  |
| **Heading end punctuation** | `heading.end-punct`   | The punctuation that ends a heading | No punctuation, Period, Colon | Yes |

## Procedures

A procedure is a numbered list where at least half of the steps start with an instruction.

| Name                       | ID                         | Looks at                      | Values                                         | Fix |
| -------------------------- | -------------------------- | ----------------------------- | ---------------------------------------------- | --- |
| **Step numbering**         | `procedure.numbering`      | How steps are numbered        | Sequential (`1. 2. 3.`), All ones (`1. 1. 1.`) | No  |
| **Step opening**           | `procedure.step-start`     | How a step starts             | Imperative verb, Other                         | No  |
| **Step end punctuation**   | `procedure.step-end-punct` | How a step ends               | Period, No punctuation                         | Yes |
| **Procedure introduction** | `procedure.intro`          | What comes before a procedure | Intro sentence with a colon, Heading only      | No  |

## Notes and warnings

| Name                  | ID                        | Looks at                         | Values                                                                                                                                              | Fix |
| --------------------- | ------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --- |
| **Note syntax**       | `admonition.syntax`       | How a note or warning is written | Blockquote label (`> **Note:**`), GitHub alert (`> [!NOTE]`), Directive (`:::note`), Hugo shortcode (`{{< note >}}`), Paragraph label (`**Note:**`) | No  |
| **Note label format** | `admonition.label-format` | The label of a note or warning   | Title case with colon (`Note:`), Upper case with colon (`NOTE:`), Title case (`Note`)                                                               | Yes |

For GitHub alerts, Hugo shortcodes, and directives, Tulis shows the marker as your docs write it.

## Code blocks

`<language>` is `shell`, `text`, `yaml`, `javascript`, `typescript`, `python`, `go`, `ruby`, `markdown`, `dockerfile`, `powershell`, `diff`, `protobuf`, `csharp`, `kotlin`, or `hcl`.

| Name                               | ID                          | Looks at                                           | Values                                        | Fix                          |
| ---------------------------------- | --------------------------- | -------------------------------------------------- | --------------------------------------------- | ---------------------------- |
| **Code fence style**               | `code.fence`                | The marks around a code block                      | Backticks (` ``` `), Tildes (`~~~`), Indented | Between backticks and tildes |
| **Language tag on code blocks**    | `code.lang-tag`             | Whether a code block names a language              | Present, Missing                              | Report only: never flagged   |
| **Language name for `<language>`** | `code.lang-name.<language>` | Which name a language gets, such as `sh` or `bash` | The names                                     | Yes                          |
| **Shell prompt**                   | `code.shell-prompt`         | Whether commands start with `$`                    | Dollar sign (`$`), No prompt                  | Yes                          |

## UI labels

| Name                | ID          | Looks at                                                | Values                                            | Fix                            |
| ------------------- | ----------- | ------------------------------------------------------- | ------------------------------------------------- | ------------------------------ |
| **UI label format** | `ui.format` | Names of buttons and menus after words such as "select" | Bold, Quotes, Code, Plain text, Hugo ui shortcode | Between bold, quotes, and code |

## Page shape

| Name                                | ID                   | Looks at                               | Values                | Fix                        |
| ----------------------------------- | -------------------- | -------------------------------------- | --------------------- | -------------------------- |
| **Intro paragraph after the title** | `shape.intro`        | Whether a paragraph follows the title  | Yes, No               | No                         |
| **Heading level jumps**             | `shape.heading-skip` | Whether headings skip a level          | No skips, Levels jump | No                         |
| **Common sections**                 | `shape.sections`     | Second-level headings that pages share | The heading names     | Report only: never flagged |

Page shape flags appear only when the whole page is checked, as on a new page.

## Sentences

| Name                        | ID                 | Looks at                                         | Values               | Fix |
| --------------------------- | ------------------ | ------------------------------------------------ | -------------------- | --- |
| **Common sentence pattern** | `template.rewrite` | A sentence close to one that at least 5 docs use | A suggested sentence | Yes |

The number 5 is the `minDocs` [setting](settings.md).

A fix is offered only when Tulis can make the change safely, so some flags of a kind that has fixes still need you.
