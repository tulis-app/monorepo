import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EXTENSION_RELEASE_FILE,
  findForbiddenWrites,
  findPublishProblems,
  findUnpinnedActions,
} from "./workflow-rules.js";

const workflow = readFileSync(
  new URL(`../../.github/workflows/${EXTENSION_RELEASE_FILE}`, import.meta.url),
  "utf8",
).replaceAll("\r\n", "\n");

function problems(text: string): string[] {
  return findPublishProblems(text, EXTENSION_RELEASE_FILE);
}

/** The workflow with the first such part changed. Fails when it is not there. */
function change(from: string, to: string): string {
  expect(workflow).toContain(from);
  return workflow.replace(from, () => to);
}

/** The same, for the part's last place, which is in the Open VSX job. */
function changeLast(from: string, to: string): string {
  const at = workflow.lastIndexOf(from);
  expect(at).toBeGreaterThan(workflow.indexOf(from));
  return workflow.slice(0, at) + to + workflow.slice(at + from.length);
}

const ENVIRONMENT = "    environment: extension-shops\n";
const IDENTITY = "      id-token: write\n";
const FETCH = "      - name: Fetch the checked extension\n";
const FILE = '"$RUNNER_TEMP/vsix/tulis.vsix"';

describe("the extension release guard", () => {
  it("accepts the workflow as it is, with LF or CRLF", () => {
    for (const text of [workflow, workflow.replaceAll("\n", "\r\n")]) {
      expect(problems(text)).toEqual([]);
      expect(findForbiddenWrites(EXTENSION_RELEASE_FILE, text)).toEqual([]);
    }
    expect(findUnpinnedActions(workflow)).toEqual([]);
    // No other file gets the two jobs' permission to ask for the identity.
    expect(findForbiddenWrites("copy.yml", workflow)).toHaveLength(2);
  });

  it.each([
    [
      "a push starts it",
      change("  workflow_dispatch:\n", "  workflow_dispatch:\n  push:\n"),
    ],
    [
      "any branch can be packed",
      change("    if: github.ref == 'refs/heads/main'\n", ""),
    ],
    ["the Marketplace needs no approval", change(ENVIRONMENT, "")],
    ["Open VSX needs no approval", changeLast(ENVIRONMENT, "")],
    [
      "a secret is used",
      change(
        ENVIRONMENT,
        `${ENVIRONMENT}    env:\n      VSCE_PAT: \${{ secrets.VSCE_PAT }}\n`,
      ),
    ],
    [
      "an action is not pinned",
      change(
        "download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2",
        "download-artifact@v8",
      ),
    ],
    [
      "a job may also change the code",
      change(IDENTITY, `${IDENTITY}      contents: write\n`),
    ],
    [
      "a step runs beside the identity",
      change(FETCH, `      - run: pnpm check:vsix\n${FETCH}`),
    ],
    [
      "install scripts may run",
      change(" --frozen-lockfile --ignore-scripts", " --frozen-lockfile"),
    ],
    ["the Marketplace key could be used", change(" --oidc", "")],
    ["an Open VSX token could be used", change(" --trusted-publishing", "")],
    [
      "the Marketplace gets another file",
      change(`--packagePath ${FILE}`, "--packagePath tulis.vsix"),
    ],
    [
      "Open VSX gets another file",
      change(`ovsx publish ${FILE}`, "ovsx publish tulis.vsix"),
    ],
  ])("refuses the workflow when %s", (_, text) => {
    expect(problems(text)).toEqual([
      expect.stringContaining("so that a person reviews it"),
    ]);
    expect(findForbiddenWrites(EXTENSION_RELEASE_FILE, text)).not.toEqual([]);
  });
});
