import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  findForbiddenWrites,
  findPublishProblems,
  findWebsiteProblems,
  PUBLISH_FILE,
  RELEASE_FILE,
} from "./workflow-rules.js";

function readWorkflow(name: string): string {
  const url = new URL(`../../.github/workflows/${name}`, import.meta.url);
  return readFileSync(url, "utf8").replaceAll("\r\n", "\n");
}

const publish = readWorkflow(PUBLISH_FILE);
const ci = readWorkflow("ci.yml");
const release = readWorkflow(RELEASE_FILE);

/** The text with one part changed. Fails when the part is not there. */
function change(text: string, from: string, to: string): string {
  expect(text).toContain(from);
  return text.replace(from, () => to);
}

const BUILD_ENV = "    env:\n";
const IF_MAIN = "    if: github.ref == 'refs/heads/main'\n";

describe("the publishing guard", () => {
  it("accepts the workflow as it is, with LF or CRLF", () => {
    for (const text of [publish, publish.replaceAll("\n", "\r\n")]) {
      expect(findPublishProblems(text)).toEqual([]);
      expect(findForbiddenWrites(PUBLISH_FILE, text)).toEqual([]);
    }
  });

  it.each([
    [
      "the build job may write",
      BUILD_ENV,
      `    permissions:\n      pages: write\n${BUILD_ENV}`,
    ],
    ["the whole file may write", "  contents: read\n", "  contents: write\n"],
    [
      "the publish job may also change the code",
      "      id-token: write\n",
      "      id-token: write\n      contents: write\n",
    ],
    [
      "permissions are written on one line",
      BUILD_ENV,
      `    permissions: { pages: write }\n${BUILD_ENV}`,
    ],
    [
      "a second job has the same permissions",
      "  publish:\n",
      "  other:\n    permissions:\n      pages: write\n      id-token: write\n  publish:\n",
    ],
    [
      "the publish job runs a second step",
      "    steps:\n      - name: Publish to GitHub Pages\n",
      "    steps:\n      - run: node scripts/site/main.ts\n      - name: Publish to GitHub Pages\n",
    ],
    [
      "a push starts it",
      "  workflow_dispatch:\n",
      "  workflow_dispatch:\n  push:\n",
    ],
    ["any branch can be built", IF_MAIN, ""],
  ])("refuses the workflow when %s", (_, from, to) => {
    const text = change(publish, from, to);
    expect(findPublishProblems(text)).toEqual([
      expect.stringContaining("so that a person reviews it"),
    ]);
    // A changed file loses its exception, so its writes are reported too.
    expect(findForbiddenWrites(PUBLISH_FILE, text)).not.toEqual([]);
  });

  it("refuses a character that can hide a line in a comment", () => {
    const lineBreak = String.fromCodePoint(0x2028);
    const text = change(publish, IF_MAIN, `    # a${lineBreak}${IF_MAIN}`);
    expect(findPublishProblems(text)).toEqual([
      expect.stringContaining("plain ASCII"),
    ]);
  });

  it("gives no other workflow the exception", () => {
    const text = change(
      ci,
      "  contents: read\n",
      "  contents: read\n  pages: write\n",
    );
    expect(findForbiddenWrites("ci.yml", text)).toHaveLength(1);
    expect(findForbiddenWrites("copy.yml", publish)).toHaveLength(2);
  });
});

describe("the npm release guard", () => {
  it("accepts the workflow as it is, with LF or CRLF", () => {
    for (const text of [release, release.replaceAll("\n", "\r\n")]) {
      expect(findPublishProblems(text, RELEASE_FILE)).toEqual([]);
      expect(findForbiddenWrites(RELEASE_FILE, text)).toEqual([]);
    }
  });

  it.each([
    [
      "a push starts it",
      "  workflow_dispatch:\n",
      "  workflow_dispatch:\n  push:\n",
    ],
    [
      "the publish job runs another step",
      "    steps:\n      - name: Fetch the checked packages\n",
      "    steps:\n      - run: npm install left-pad\n      - name: Fetch the checked packages\n",
    ],
    [
      "the publish job may also change the code",
      "      id-token: write\n",
      "      id-token: write\n      contents: write\n",
    ],
    ["the environment is missing", "    environment: npm\n", ""],
    ["any branch can be built", IF_MAIN, ""],
    [
      "a secret is used",
      "    environment: npm\n",
      "    environment: npm\n    env:\n      NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}\n",
    ],
  ])("refuses the workflow when %s", (_, from, to) => {
    const text = change(release, from, to);
    expect(findPublishProblems(text, RELEASE_FILE)).toEqual([
      expect.stringContaining("so that a person reviews it"),
    ]);
    expect(findForbiddenWrites(RELEASE_FILE, text)).not.toEqual([]);
  });
});

describe("the website job of ci.yml", () => {
  it.each([
    ["is gone", "    name: Website\n", "    name: Site\n"],
    [
      "can be skipped",
      "    name: Website\n",
      "    name: Website\n    if: false\n",
    ],
    [
      "passes after a failed build",
      "        run: pnpm build\n",
      "        run: pnpm build || true\n",
    ],
    [
      "runs its commands in another shell",
      "\njobs:\n",
      "\ndefaults: {}\njobs:\n",
    ],
  ])("is refused when it %s", (_, from, to) => {
    expect(findWebsiteProblems(change(ci, from, to))).toHaveLength(1);
  });
});
