// What the product has that a reference page does not mention. A name counts
// only when the page writes all of it, so a longer name never stands in.
import {
  boldSpans,
  codeSpans,
  headings,
  proseLines,
  type Page,
} from "./markdown.js";
import type { CommandDefinition, OptionDefinition } from "./read-product.js";

/** True for the name alone, or followed by its argument, such as `<page>`. */
function names(span: string, name: string): boolean {
  return (
    span === name ||
    span.startsWith(`${name} <`) ||
    span.startsWith(`${name} [`)
  );
}

function mentions(lines: readonly string[], name: string): boolean {
  return lines.some((line) =>
    codeSpans(line).some((span) => names(span, name)),
  );
}

/** The lines under the heading for a command, up to the next heading. */
function sectionOf(page: Page, command: string): string[] | undefined {
  const all = headings(page.text);
  const at = all.findIndex((heading) =>
    codeSpans(heading.text).some((span) => names(span, command)),
  );
  const start = all[at];
  if (start === undefined) return undefined;
  return proseLines(page.text).slice(start.line, all[at + 1]?.line);
}

/** The ways to type an option: `-h` and `--help`. */
function flagsOf({ short, long }: OptionDefinition): string[] {
  return [short, long].filter((flag) => flag !== undefined);
}

export function findMissingCommands(
  program: CommandDefinition,
  page: Page,
): string[] {
  const everywhere = proseLines(page.text);
  const problems: string[] = [];
  const help = program.createHelp();
  // `--help` is only in the first list, and an option left out of help only in
  // the second.
  const ownOptions = new Set([
    ...help.visibleOptions(program),
    ...program.options,
  ]);
  for (const flag of [...ownOptions].flatMap(flagsOf)) {
    if (!mentions(everywhere, flag)) {
      problems.push(`${page.path} is missing the option \`${flag}\`. Add it.`);
    }
  }
  const visit = (parent: CommandDefinition, prefix: string): void => {
    for (const command of parent.createHelp().visibleCommands(parent)) {
      const name = `${prefix} ${command.name()}`;
      if (!mentions(everywhere, name)) {
        problems.push(
          `${page.path} is missing the command \`${name}\`. Add a section for it.`,
        );
        continue;
      }
      const section = sectionOf(page, name) ?? [];
      const missing = (what: string, text: string): void => {
        if (mentions(section, text)) return;
        problems.push(
          `${page.path} is missing the ${what} \`${text}\` of \`${name}\`. Add it under the heading for that command.`,
        );
      };
      for (const alias of command.aliases()) {
        missing("other name", `${prefix} ${alias}`);
      }
      for (const option of command.options) {
        for (const flag of flagsOf(option)) missing("option", flag);
        for (const value of option.argChoices ?? []) {
          missing(`${option.long ?? "option"} value`, value);
        }
      }
      visit(command, name);
    }
  };
  visit(program, program.name());
  return problems;
}

/** How each list of keys in the engine is written on a page. */
const WRITTEN: Readonly<Record<string, (key: string) => string>> = {
  TOP_KEYS: (key) => `\`${key}\``,
  DOC_TYPES_KEYS: (key) => `\`docTypes.${key}\``,
  // `include` is a top key too, so a rule's keys say where they belong.
  RULE_KEYS: (key) => `\`${key}\` (in a rule)`,
  TUNING_KEYS: (key) => `\`tuning.${key}\``,
  WEIGHT_KEYS: (key) => `\`tuning.confidenceWeights.${key}\``,
  GROUP_KEYS: (key) => `\`${key}\``,
  GROUP_CONTENT_KEYS: (key) => `\`${key}\``,
  REJECTED_KEYS: (key) => `\`${key}\``,
};

export function findMissingKeys(
  lists: ReadonlyMap<string, readonly string[]>,
  page: Page,
): string[] {
  const lines = proseLines(page.text);
  return [...lists].flatMap(([list, keys]) => {
    const written = WRITTEN[list];
    if (written === undefined) {
      return [
        `The engine has a new list of keys, ${list}. Say in tests/docs/find-missing-names.ts how ${page.path} writes them.`,
      ];
    }
    return keys
      .map(written)
      .filter((name) => !lines.some((line) => line.includes(name)))
      .map((name) => `${page.path} is missing the key ${name}. Add a row.`);
  });
}

/** Names that must each be a code span of their own on the page. */
export function findMissingCode(
  wanted: Iterable<string>,
  what: string,
  page: Page,
): string[] {
  const found = new Set(proseLines(page.text).flatMap(codeSpans));
  return [...wanted]
    .filter((name) => !found.has(name))
    .map((name) => `${page.path} is missing the ${what} \`${name}\`. Add it.`);
}

/** A language's check is written once, as a pattern and a list of languages. */
export function findMissingChecks(
  checks: Iterable<string>,
  page: Page,
): string[] {
  const prefix = "code.lang-name.";
  const wanted = new Set<string>();
  const languages: string[] = [];
  for (const check of checks) {
    if (check.startsWith(prefix)) {
      wanted.add(`${prefix}<language>`);
      languages.push(check.slice(prefix.length));
    } else {
      wanted.add(check);
    }
  }
  return [
    ...findMissingCode(wanted, "check", page),
    ...findMissingCode(languages, "language", page),
  ];
}

export interface Contributions {
  readonly commands: readonly {
    readonly title: string;
    readonly category: string;
  }[];
  readonly configuration: {
    readonly properties: Readonly<Record<string, unknown>>;
  };
}

export function findMissingExtensionNames(
  contributes: Contributions,
  page: Page,
): string[] {
  const bold = new Set(proseLines(page.text).flatMap(boldSpans));
  return [
    ...contributes.commands
      .map(({ category, title }) => `${category}: ${title}`)
      .filter((name) => !bold.has(name))
      .map(
        (name) =>
          `${page.path} is missing the command **${name}**. Add it to the commands table.`,
      ),
    ...findMissingCode(
      Object.keys(contributes.configuration.properties),
      "setting",
      page,
    ),
  ];
}
