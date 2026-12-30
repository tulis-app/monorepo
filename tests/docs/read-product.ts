// Reads from the product the lists the docs must cover, so that none of them is
// typed here by hand. Sources are read as syntax trees, never run.
import { runCli } from "@tulis-app/cli";
import ts from "typescript";
import { vi } from "vitest";
import { forEachNode } from "../network/parse-code.js";

/** What the checks read from a command definition. */
export interface CommandDefinition {
  name(): string;
  aliases(): readonly string[];
  readonly options: readonly OptionDefinition[];
  createHelp(): {
    visibleCommands(of: CommandDefinition): CommandDefinition[];
    visibleOptions(of: CommandDefinition): OptionDefinition[];
  };
}

export interface OptionDefinition {
  readonly short?: string | undefined;
  readonly long?: string | undefined;
  /** The values it takes, when they are a fixed list. */
  readonly argChoices?: readonly string[] | undefined;
}

const made = vi.hoisted((): unknown[] => []);

// The CLI's own copy of commander, which the root does not depend on, with a
// note taken of each program the CLI builds.
vi.mock(
  "../../packages/cli/node_modules/commander/index.js",
  async (importOriginal) => {
    const commander = await importOriginal<{ Command: new () => object }>();
    class Noted extends commander.Command {
      constructor() {
        super();
        made.push(this);
      }
    }
    return { ...commander, Command: Noted };
  },
);

function isDefinition(value: unknown): value is CommandDefinition {
  return typeof value === "object" && value !== null && "createHelp" in value;
}

/**
 * The program `tulis` builds. It comes from the built CLI, so run
 * `pnpm typecheck` after changing a command.
 */
export async function readProgram(): Promise<CommandDefinition> {
  const stream = { write: (): void => undefined };
  await runCli(["--version"], {
    cwd: ".",
    env: {},
    stdout: stream,
    stderr: stream,
  });
  const program = made[0];
  if (!isDefinition(program)) {
    throw new Error("Could not get the command definitions of tulis.");
  }
  return program;
}

function literalText(node: ts.Node): string {
  if (ts.isStringLiteral(node)) return node.text;
  throw new Error(`Not a plain string: ${node.getText()}`);
}

/** Every `const ..._KEYS = [...]` of a source file, by the constant's name. */
export function readKeyLists(
  fileName: string,
  source: string,
): Map<string, string[]> {
  const lists = new Map<string, string[]>();
  forEachNode(fileName, source, (node) => {
    if (!ts.isVariableDeclaration(node)) return;
    const name = node.name.getText();
    if (!name.endsWith("_KEYS") || node.initializer === undefined) return;
    let value: ts.Expression = node.initializer;
    if (ts.isAsExpression(value)) value = value.expression;
    if (!ts.isArrayLiteralExpression(value)) {
      throw new Error(`${name} is not a plain list, so it can't be read.`);
    }
    lists.set(name, value.elements.map(literalText));
  });
  return lists;
}

/** The members of a type that is a union of strings, such as `ErrorCode`. */
export function readStringUnion(
  fileName: string,
  source: string,
  typeName: string,
): string[] {
  const members: string[] = [];
  forEachNode(fileName, source, (node) => {
    if (!ts.isTypeAliasDeclaration(node) || node.name.text !== typeName) return;
    const types = ts.isUnionTypeNode(node.type) ? node.type.types : [node.type];
    for (const type of types) {
      if (!ts.isLiteralTypeNode(type)) {
        throw new Error(
          `${typeName} has a member that is not a plain string: ${type.getText()}`,
        );
      }
      members.push(literalText(type.literal));
    }
  });
  return members;
}
