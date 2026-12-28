---
description: Every form of ignore comment for Markdown and MDX pages, what each covers, and common mistakes.
---

# Ignore comments

An ignore comment tells Tulis to skip part of a page. Put it on its own line.

## Forms

| Form          | In `.md`                      | In `.mdx`                    | What it covers                    |
| ------------- | ----------------------------- | ---------------------------- | --------------------------------- |
| Next block    | `<!-- tulis-ignore -->`       | `{/* tulis-ignore */}`       | The block after the comment       |
| Start of part | `<!-- tulis-ignore-start -->` | `{/* tulis-ignore-start */}` | Everything up to the matching end |
| End of part   | `<!-- tulis-ignore-end -->`   | `{/* tulis-ignore-end */}`   | Closes the last open start        |

A block is a heading, a paragraph, a whole list, a table, or a code block. The comment covers the next block at the same level, so inside a list item it covers the next block in that item. Two comments in a row both cover the block after them. Parts can sit inside other parts.

In an `.mdx` page, use only the `{/* */}` form. An HTML comment makes the page fail as MDX.

## Check IDs and reasons

| To                  | Write                                                        |
| ------------------- | ------------------------------------------------------------ |
| Skip every check    | No ID                                                        |
| Skip one check      | `<!-- tulis-ignore term.login.verb -->`                      |
| Skip several checks | `<!-- tulis-ignore heading.case.h2plus, term.login.verb -->` |
| Give a reason       | `<!-- tulis-ignore term.login.verb: quoting the button -->`  |

Separate IDs with spaces or commas. Name up to 10. The whole comment can have up to 1000 characters. `tulis-ignore-end` takes no IDs. For the IDs, see [Checks](checks.md).

On a published page, the skipped part doesn't count towards your house style either. If the comment names checks, that's true only for those checks.

## Mistakes

`tulis check` lists these below the results, with the line. In VS Code, they're in the notes of the side panel.

| Mistake                                          | Message                                                                                      |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| A misspelled ending, such as `tulis-ignore-stop` | unknown ignore comment, no effect. Use tulis-ignore, tulis-ignore-start or tulis-ignore-end. |
| A badly formed ID, such as `Email`               | wrong check name in the ignore comment, no effect. Names look like term.sign-in.             |
| More than 10 IDs                                 | ignore comment names more than 10 checks, no effect.                                         |
| IDs on an end comment                            | tulis-ignore-end can't name checks, no effect.                                               |
| Over 1000 characters                             | ignore comment too long, no effect.                                                          |
| Not on its own line                              | ignore comment needs its own line, no effect.                                                |
| No block after the comment                       | nothing after the ignore comment to ignore.                                                  |
| A start with no end                              | tulis-ignore-start has no end, so the rest of the page is ignored.                           |
| An end with no start                             | tulis-ignore-end has no start, no effect.                                                    |

> [!IMPORTANT]
> Two mistakes give no message, and the comment does nothing: a mistyped ID that still looks like one, such as `term.emial`, and a comment that doesn't begin with `tulis-ignore`, such as `tulis-ignor`. If a flag stays, check the spelling.
