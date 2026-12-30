/**
 * The output of `tulis check --format github`: one workflow command per flag
 * and per page skipped as a link or for its name, which GitHub shows as notes
 * on the pull request, then a plain summary line.
 * The wording lives in `github-messages.ts`.
 */
import { toSafeText } from "@tulis-app/pena";
import {
  GITHUB_SKIPPED_TITLE,
  githubCheckMessage,
  githubRewriteMessage,
  githubSkippedMessage,
  githubSummaryMessage,
  githubTitleMessage,
} from "../github-messages.js";
import { notCheckedMessage, pageLineMessage } from "../messages.js";
import { breakLogCommands } from "../workflow-log.js";
import {
  checkIdOf,
  checkReportWarningLines,
  countReport,
} from "./check-output.js";
import {
  flagLevel,
  type CheckReport,
  type PageResult,
  type ReportedFlag,
} from "./check-result.js";

/** How many notes of each kind GitHub is sure to show on a pull request. */
const NOTES_SHOWN_PER_KIND = 10;

/** Escapes the message of a workflow command. "%" goes first. */
function escapeData(text: string): string {
  return text
    .replaceAll("%", "%25")
    .replaceAll("\r", "%0D")
    .replaceAll("\n", "%0A");
}

/** Escapes a property of a workflow command, where ":" and "," also count. */
function escapeProperty(text: string): string {
  return escapeData(text).replaceAll(":", "%3A").replaceAll(",", "%2C");
}

function messageOf(reported: ReportedFlag): string {
  if (reported.kind === "rewrite") {
    const { rewrite, match } = reported.rewrite;
    return githubRewriteMessage(rewrite, match.docs);
  }
  const { observation, winner, verdict } = reported.flag;
  return githubCheckMessage(observation.dimension, winner, verdict);
}

function annotation(
  file: string,
  reported: ReportedFlag,
  safe: (text: string) => string,
): string {
  const { start, end } = reported.range;
  const oneLine = start.line === end.line;
  const properties = [
    // The true path, so that GitHub can find the file: only escaped.
    `file=${escapeProperty(file)}`,
    `line=${String(start.line)}`,
    // GitHub rejects columns on a note that spans lines.
    ...(oneLine ? [`col=${String(start.column)}`] : []),
    `endLine=${String(end.line)}`,
    ...(oneLine ? [`endColumn=${String(end.column)}`] : []),
    `title=${escapeProperty(safe(githubTitleMessage(checkIdOf(reported))))}`,
  ];
  const command = flagLevel(reported) === "strong" ? "warning" : "notice";
  return `::${command} ${properties.join(",")}::${escapeData(safe(messageOf(reported)))}`;
}

/** Why a page gets a warning of its own; undefined for every other page. */
function skippedReason({
  result,
}: PageResult): "link" | "bad-name" | undefined {
  if (result.kind !== "not-checked") {
    return undefined;
  }
  const { kind } = result.reason;
  return kind === "link" || kind === "bad-name" ? kind : undefined;
}

/** The warning for a page left unchecked. */
function skippedNote(
  file: string,
  reason: "link" | "bad-name",
  safe: (text: string) => string,
): string {
  // A name with unsafe characters is left out: escaping would not remove them.
  const named =
    reason === "link" && toSafeText(file, { maxLength: file.length }) === file;
  const properties = [
    ...(named ? [`file=${escapeProperty(file)}`] : []),
    `title=${escapeProperty(GITHUB_SKIPPED_TITLE)}`,
  ];
  const message = safe(githubSkippedMessage(file, reason));
  return `::warning ${properties.join(",")}::${escapeData(message)}`;
}

/**
 * stdout for --format github: the pages skipped as links or for their names,
 * the strong flags of every page, then the hints, then the summary. In GitHub
 * Actions, text inside a note can't hold another command.
 */
export function renderCheckGithub(
  report: CheckReport,
  options: { readonly inActions: boolean },
): string {
  const safe = options.inActions ? breakLogCommands : (text: string) => text;
  const flags = report.pages.flatMap(({ file, result }) =>
    result.kind === "checked"
      ? result.flags.map((reported) => ({ file, reported }))
      : [],
  );
  const strong = flags.filter((f) => flagLevel(f.reported) === "strong");
  const hints = flags.filter((f) => flagLevel(f.reported) === "hint");
  const skipped = report.pages.flatMap((page) => {
    const reason = skippedReason(page);
    return reason === undefined ? [] : [skippedNote(page.file, reason, safe)];
  });
  const summary = githubSummaryMessage(
    countReport(report),
    skipped.length + strong.length > NOTES_SHOWN_PER_KIND ||
      hints.length > NOTES_SHOWN_PER_KIND,
  );
  const notes = [...strong, ...hints].map(({ file, reported }) =>
    annotation(file, reported, safe),
  );
  return `${[...skipped, ...notes, summary].join("\n")}\n`;
}

/**
 * The plain lines for stderr: the warnings, then why pages weren't checked,
 * apart from those that have a note of their own.
 */
export function githubStderrLines(report: CheckReport): string[] {
  return [
    ...checkReportWarningLines(report),
    ...report.pages.flatMap((page) =>
      page.result.kind === "not-checked" && skippedReason(page) === undefined
        ? [pageLineMessage(page.file, notCheckedMessage(page.result.reason))]
        : [],
    ),
  ];
}
