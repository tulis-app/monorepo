// The publishing and website rules are tested in publish-workflow.test.ts.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  findAuditProblems,
  findOldestGitProblems,
  findSmokeProblems,
  findTestJobProblems,
  findUnpinnedActions,
  findWindowsSmokeProblems,
  findWritePermissions,
  hasTopLevelReadPermissions,
} from "./workflow-rules.js";

const SHA = "3d3c42e5aac5ba805825da76410c181273ba90b1";
const ENGINES = "^1.107.0";

const real = readFileSync(
  new URL("../../.github/workflows/ci.yml", import.meta.url),
  "utf8",
).replace(/\r\n/g, "\n");

const crlf = (text: string): string => text.replace(/\n/g, "\r\n");

/** The text with each change made. A change that finds nothing fails. */
function edit(text: string, ...changes: [string, string][]): string {
  return changes.reduce((before, [from, to]) => {
    // A function keeps `$` in the new text as it is.
    const after = before.replace(from, () => to);
    expect(after, `nothing to change: ${from}`).not.toBe(before);
    return after;
  }, text);
}

/** The lines of one job in the real workflow, its key first. */
function jobText(key: string): string {
  const start = real.indexOf(`  ${key}:\n`);
  expect(start, `no job ${key}`).toBeGreaterThan(0);
  const next = /\n {2}[\w-]+:\n/.exec(real.slice(start));
  return real.slice(start, next ? start + next.index + 1 : undefined);
}

/** The real workflow with changes to one job only. */
function inJob(key: string, ...changes: [string, string][]): string {
  const job = jobText(key);
  return edit(real, [job, edit(job, ...changes)]);
}

/** What each problem says, without the lines a step or list should hold. */
const headings = (problems: readonly string[]): string[] =>
  problems.map((problem) =>
    (problem.split("\n")[0] ?? "").replace(/(must hold only: ).*/, "$1"),
  );

const onlyStep = (title: string) => `step "${title}" must hold only: `;
const wrongSteps = "the steps must be exactly, in this order:";

describe("findUnpinnedActions", () => {
  it("accepts pinned actions, comments and mentions in other text", () => {
    const text = [
      `uses: actions/checkout@${SHA} # v7.0.1`,
      `  - uses: github/codeql-action/init@${SHA}`,
      `uses: "actions/checkout@${SHA}"`,
      `uses: 'actions/checkout@${SHA}' # v7`,
      "# uses: foo@v1",
      "run: echo uses: foo@v1",
    ].join("\n");
    expect(findUnpinnedActions(text)).toEqual([]);
  });

  it("flags every unpinned action with its line number", () => {
    const bad = [
      "uses: actions/checkout@v7",
      "uses: actions/checkout@main",
      "- uses: actions/checkout@3d3c42e",
      `uses: actions/checkout@${SHA}0`,
      `uses: actions/checkout@${SHA.toUpperCase()}`,
      `uses: actions/checkout@${"g".repeat(40)}`,
      "uses: ./local-action",
      "uses: docker://alpine:3",
      '- "uses": actions/checkout@v7',
      "'uses' : actions/checkout@v7",
      "steps: [{ name: a, uses: actions/checkout@v7 }]",
      `uses: "actions/checkout@${SHA}`,
    ];
    const found = bad.map((text, at) => ({ line: at + 1, text }));
    expect(findUnpinnedActions(bad.join("\n"))).toEqual(found);
    expect(findUnpinnedActions(bad.join("\r\n"))).toEqual(found);
  });
});

describe("findWritePermissions", () => {
  it("allows read, none, read-all and the word in a comment", () => {
    const text = [
      "contents: read",
      "packages: none",
      "permissions: read-all",
      "permissions: { contents: read } # not write",
      "# contents: write",
    ].join("\n");
    expect(findWritePermissions(text)).toEqual([]);
  });

  it("flags every way to write the word, or to hide it", () => {
    const bad = [
      "contents: write",
      "permissions: write-all",
      'contents: "write"',
      "contents: 'write'",
      "write }",
      "contents: write # needed for release",
      "permissions: { contents: write }",
      '{ "a #": none, contents: write }',
      String.raw`contents: "wr\x69te"`,
      'contents: "wri\\',
      `{ a:${String.fromCodePoint(0xa0)}b }`,
    ];
    const found = bad.map((text, at) => ({ line: at + 1, text }));
    expect(findWritePermissions(bad.join("\n"))).toEqual(found);
    expect(findWritePermissions(bad.join("\r\n"))).toEqual(found);
  });
});

describe("hasTopLevelReadPermissions", () => {
  it("is true only for read permissions at the top level", () => {
    const good = [
      "name: CI\npermissions:\n  contents: read\n",
      "permissions: # read only\r\n",
      "permissions:   \n",
      "permissions: read-all\r\n",
      "permissions: {}\n",
    ];
    const bad = [
      "jobs:\n  a:\n    permissions:\n      contents: read\n",
      "name: CI\n",
      "permissions: write-all\n",
    ];
    expect(good.filter((text) => !hasTopLevelReadPermissions(text))).toEqual(
      [],
    );
    expect(bad.filter(hasTopLevelReadPermissions)).toEqual([]);
  });
});

describe("findAuditProblems", () => {
  const command = "run: pnpm audit --audit-level high";
  const runsOn = "    runs-on: ubuntu-latest\n";

  it("accepts the workflow as it is, with LF or CRLF", () => {
    expect(findAuditProblems(real)).toEqual([]);
    expect(findAuditProblems(crlf(real))).toEqual([]);
  });

  it("reports every key that could let a failed audit pass", () => {
    const changed = edit(
      inJob("checks", [
        runsOn,
        `${runsOn}    continue-on-error: true\n    "if": github.ref == 1\n    needs: test\n`,
      ]),
      ["jobs:\n", "defaults:\n  run:\n    shell: bash {0} || true\njobs:\n"],
    );
    const passes = (line: string) => `can let a failed audit pass: ${line}`;
    expect(findAuditProblems(changed)).toEqual([
      passes("defaults:"),
      passes("continue-on-error: true"),
      passes('"if": github.ref == 1'),
      passes("needs: test"),
    ]);
  });

  it("reports an audit step that holds more or other than its command", () => {
    const changed = inJob(
      "checks",
      ["--prod ", "--prod --no-optional "],
      [command, `${command}\n          || true`],
    );
    expect(findAuditProblems(changed)).toEqual([
      `${onlyStep("Audit production dependencies")}run: pnpm audit --prod --audit-level high`,
      `${onlyStep("Audit development tools")}${command}`,
    ]);
  });

  it("reports a missing step or job", () => {
    const gone = inJob("checks", [
      "name: Audit production dependencies",
      "name: Audit",
    ]);
    expect(findAuditProblems(gone)).toEqual([
      'no step "Audit production dependencies"',
    ]);
    const renamed = inJob("checks", ["name: Lint and audit", "name: Lint"]);
    expect(findAuditProblems(renamed)).toEqual([
      'no job named "Lint and audit"',
    ]);
  });
});

describe("findOldestGitProblems", () => {
  const changedJob = (...changes: [string, string][]) =>
    inJob("oldest-git", ...changes);
  const runsOn = "    runs-on: ubuntu-latest\n";
  const testRun = "run: pnpm exec vitest run packages";
  const testStep = `      - name: Run the engine and command tests\n        ${testRun}\n`;

  it("accepts the workflow as it is, with LF or CRLF", () => {
    expect(findOldestGitProblems(real)).toEqual([]);
    expect(findOldestGitProblems(crlf(real))).toEqual([]);
  });

  it("reports a renamed job", () => {
    const changed = changedJob(["(oldest git)", "(old git)"]);
    expect(findOldestGitProblems(changed)).toEqual([
      'no job named "Test (oldest git)"',
    ]);
  });

  it("reports a file setting that reaches into the job", () => {
    const changed = edit(real, ["jobs:\n", "env:\n  A: b\njobs:\n"]);
    expect(findOldestGitProblems(changed)).toEqual([
      "can change or hide the test run: env:",
    ]);
  });

  it("reports job settings that are not on the list", () => {
    const lines = [
      "if: false",
      '"continue-on-error" : true',
      "needs: test",
      "env: { PATH: /usr/bin }",
      "defaults: { run: { shell: 'bash {0} || true' } }",
      "strategy: { matrix: { os: [] } }",
      // Ends like a key that is allowed.
      "container: { image: node, name: git }",
    ];
    const added = lines.map((line) => `    ${line}\n`).join("");
    const changed = changedJob([
      runsOn,
      `    runs-on: ubuntu-latest-arm\n${added}`,
    ]);
    expect(findOldestGitProblems(changed)).toEqual(
      ["runs-on: ubuntu-latest-arm", ...lines].map(
        (line) => `not allowed in the oldest git job: ${line}`,
      ),
    );
  });

  it("reports each step that holds more or other than its command", () => {
    const changed = changedJob(
      ['"c060291a', '"d060291a'],
      ["oldest-git/bin", "other-git/bin"],
      ['run: test "$(git', 'if: false\n        run: test "$(git'],
      [testRun, `${testRun} || true`],
    );
    expect(headings(findOldestGitProblems(changed))).toEqual([
      onlyStep("Check the git 2.25.0 source"),
      onlyStep("Use git 2.25.0 from here on"),
      onlyStep("Check that git is 2.25.0"),
      onlyStep("Run the engine and command tests"),
    ]);
  });

  it.each<[string, [string, string][]]>([
    ["renamed", [["- name: Build git 2.25.0", "- name: Build git"]]],
    ["added without a name", [[testStep, `      - run: echo\n${testStep}`]]],
    ["added at the end", [[testStep, `${testStep}      - run: echo\n`]]],
    ["missing at the end", [[testStep, ""]]],
    // A source built before its check could be a changed one.
    [
      "in another order",
      [
        ["- name: Check the git 2.25.0 source", "- name: later"],
        ["- name: Build git 2.25.0", "- name: Check the git 2.25.0 source"],
        ["- name: later", "- name: Build git 2.25.0"],
      ],
    ],
  ])("reports a step %s", (_what, changes) => {
    const found = findOldestGitProblems(changedJob(...changes));
    expect(headings(found)).toEqual([wrongSteps]);
    // The message lists the steps, one to a line.
    expect(found[0]).toContain(
      "- name: Check out the code\n- name: Set up pnpm",
    );
  });

  it("is not fooled by a step written inside another step's text", () => {
    const decoy = [
      "        env:",
      "          TEXT: |",
      ...testStep.split("\n").map((line) => `      ${line}`),
    ].join("\n");
    const install = "run: pnpm install --frozen-lockfile\n";
    const changed = changedJob(
      [testRun, "run: true"],
      [install, `${install}${decoy}\n`],
    );
    expect(headings(findOldestGitProblems(changed))).toEqual([
      onlyStep("Run the engine and command tests"),
    ]);
  });

  it("reports a cache of anything but the download, however written", () => {
    const paths = [
      '"path" : ~/oldest-git',
      "path: |",
      "with: { key: a, path: ~/oldest-git }",
    ];
    const changed = changedJob([
      "path: .cache/git-2.25.0.tar.xz",
      paths.join("\n          "),
    ]);
    expect(findOldestGitProblems(changed)).toEqual(
      paths.map((line) => `only the downloaded source may be cached: ${line}`),
    );
  });
});

describe("findTestJobProblems", () => {
  const runsOn = "    runs-on: ${{ matrix.os }}\n";
  const strategy = "the strategy must be exactly:";

  it.each([
    [
      runsOn,
      "    runs-on: ubuntu-latest\n",
      [
        "not allowed in the test job: runs-on: ubuntu-latest",
        "the test job must keep: runs-on: ${{ matrix.os }}",
      ],
    ],
    [
      runsOn,
      `${runsOn}    if: false\n`,
      ["not allowed in the test job: if: false"],
    ],
    [
      runsOn,
      `${runsOn}    continue-on-error: true\n`,
      ["not allowed in the test job: continue-on-error: true"],
    ],
    [
      "timeout-minutes: 40",
      "timeout-minutes: 1",
      [
        "not allowed in the test job: timeout-minutes: 1",
        "the test job must keep: timeout-minutes: 40",
      ],
    ],
    [", windows-latest", "", [strategy]],
    ["fail-fast: false\n", "fail-fast: true\n", [strategy]],
    ["run: pnpm test\n", "run: pnpm test || true\n", [onlyStep("Run tests")]],
    [
      "run: pnpm check:vsix\n",
      "run: pnpm check:vsix\n        if: false\n",
      [onlyStep("Check the VS Code package")],
    ],
    [
      "      - name: Check the packages\n        run: pnpm check:packages\n",
      "",
      [wrongSteps],
    ],
  ])("reports %j changed to %j", (from, to, expected) => {
    const changed = inJob("test", [from, to]);
    expect(headings(findTestJobProblems(changed))).toEqual(expected);
  });
});

describe("findSmokeProblems", () => {
  const problemsOf = (text: string, engines = ENGINES): string[] =>
    headings(findSmokeProblems(text, engines));
  const changedJob = (...changes: [string, string][]) =>
    inJob("smoke", ...changes);
  const runsOn = "    runs-on: ubuntu-latest\n";
  const oldest = `          - label: oldest\n            version: "1.107.0"\n            sha256: 9cf13545117c297dce550eb187795c608a6bdad1d6acbc8450daceb6e06cbdbd\n`;
  const name = "name: Smoke tests (${{ matrix.label }} VS Code)";
  const needs = (lowest: string) =>
    `engines.vscode is ^${lowest}, so the oldest VS Code in the job must be ${lowest}`;

  it("accepts both smoke jobs as they are, with LF or CRLF", () => {
    for (const text of [real, crlf(real)]) {
      expect(findSmokeProblems(text, ENGINES)).toEqual([]);
      expect(findWindowsSmokeProblems(text, ENGINES)).toEqual([]);
    }
  });

  it("reports a renamed job", () => {
    const changed = changedJob([name, "name: Smoke tests"]);
    expect(problemsOf(changed)).toEqual([`no job named "${name.slice(6)}"`]);
  });

  it("reports job settings that are not on the list", () => {
    const lines = [
      "runs-on: self-hosted",
      "if: false",
      "permissions: write-all",
    ];
    const changed = changedJob([
      runsOn,
      lines.map((line) => `    ${line}\n`).join(""),
    ]);
    expect(problemsOf(changed)).toEqual(
      lines.map((line) => `not allowed in the smoke job: ${line}`),
    );
  });

  it("reports file settings that reach into or hide the job", () => {
    // The ways YAML can write a key, and two that turn the job into text.
    const lines = [
      "defaults:",
      "'env' : { PATH: /usr/bin }",
      "? env",
      "&a env:",
      '"\\x65nv":',
      "---",
      "run-name: |",
      "name: |",
    ];
    const changed = edit(real, ["jobs:\n", `${lines.join("\n")}\njobs:\n`]);
    expect(problemsOf(changed)).toEqual(
      lines.map((line) => `can change or hide the test run: ${line}`),
    );
  });

  it("reports a matrix that drops or changes an entry", () => {
    const keep = (label: string) => `the matrix must keep the ${label} entry:`;
    expect(problemsOf(changedJob([oldest, ""]))).toEqual([
      keep("oldest"),
      needs("1.107.0"),
    ]);
    expect(problemsOf(changedJob(['"1.151.1"', '"1.150.0"']))).toEqual([
      keep("newer"),
    ]);
    const excluded = changedJob([
      "        include:",
      "        exclude: [{ label: oldest }]\n        include:",
    ]);
    expect(problemsOf(excluded)).toEqual(["the strategy must be exactly:"]);
    const stops = changedJob(["fail-fast: false", "fail-fast: true"]);
    expect(problemsOf(stops)).toEqual(["the strategy must be exactly:"]);
  });

  it("reports when the extension accepts another lowest version", () => {
    expect(problemsOf(real, "^1.108.0")).toEqual([needs("1.108.0")]);
    expect(problemsOf(real, ">=1.0.0")).toEqual([
      "engines.vscode must be ^ and a whole version, not >=1.0.0",
    ]);
  });

  it("reports a changed step, action or cached folder", () => {
    const changed = changedJob(
      ["persist-credentials: false", "persist-credentials: true"],
      ["path: .cache/vscode.tar.gz", "path: ${{ runner.temp }}/vscode"],
      ["uses: pnpm/action-setup@", "uses: other/action-setup@"],
      ["--check --strict", "--check --strict || true"],
      [
        "pnpm check:extension\n",
        "pnpm check:extension\n        continue-on-error: true\n",
      ],
    );
    expect(problemsOf(changed)).toEqual([
      onlyStep("Check out the code"),
      onlyStep("Set up pnpm (version from package.json)"),
      onlyStep("Cache the VS Code download"),
      onlyStep("Check the VS Code download"),
      onlyStep("Check the extension in VS Code"),
      "only the downloaded file may be cached: path: ${{ runner.temp }}/vscode",
    ]);
  });

  it("reports a weakened or removed check of the packed extension", () => {
    const weakened = changedJob([
      '--vsix "$RUNNER_TEMP/vsix/tulis.vsix"\n',
      '--vsix "$RUNNER_TEMP/vsix/tulis.vsix" || true\n',
    ]);
    expect(problemsOf(weakened)).toEqual([
      onlyStep("Check the installed extension in VS Code"),
    ]);
    const removed = changedJob([
      '      - name: Pack the extension\n        run: pnpm check:vsix --out "$RUNNER_TEMP/vsix"\n',
      "",
    ]);
    expect(problemsOf(removed)).toEqual([wrongSteps]);
  });

  it("reports an added step", () => {
    const unpack = "      - name: Unpack VS Code\n";
    const changed = changedJob([unpack, `      - run: echo\n${unpack}`]);
    expect(problemsOf(changed)).toEqual([wrongSteps]);
  });

  it("reports a sandbox turned off in another job", () => {
    const changed = edit(real, ["run: pnpm lint", "run: code --no-sandbox"]);
    expect(problemsOf(changed)).toEqual([
      "the sandbox must stay on: run: code --no-sandbox",
    ]);
  });
});

describe("findWindowsSmokeProblems", () => {
  const problemsOf = (text: string): string[] =>
    headings(findWindowsSmokeProblems(text, ENGINES));
  const changedJob = (...changes: [string, string][]) =>
    inJob("smoke-windows", ...changes);

  // The window check knows GitHub's machines by settings GitHub makes, so no
  // line of the job may set them.
  it("holds every step to its own lines", () => {
    const job = jobText("smoke-windows");
    const titles = [...job.matchAll(/^ {6}- name: (.*)$/gm)].map(
      (match) => match[1] ?? "",
    );
    expect(titles).toHaveLength(13);
    const set = "        env: { GITHUB_ACTIONS: 'true' }";
    const changed = edit(real, [
      job,
      job.replace(/^ {6}- name: .*$/gm, (line) => `${line}\n${set}`),
    ]);
    expect(problemsOf(changed)).toEqual(titles.map(onlyStep));
  });

  it("reports job defaults other than the bash shell", () => {
    for (const shell of [
      "shell: bash {0} || true",
      "shell: bash\n        working-directory: scripts",
    ]) {
      expect(problemsOf(changedJob(["shell: bash", shell])), shell).toEqual([
        "the defaults of the Windows smoke job must be exactly:",
      ]);
    }
  });
});

describe.each([
  ["checks", findAuditProblems],
  ["oldest-git", findOldestGitProblems],
  ["test", findTestJobProblems],
  ["smoke", (text: string) => findSmokeProblems(text, ENGINES)],
  ["smoke-windows", (text: string) => findWindowsSmokeProblems(text, ENGINES)],
] as const)("the guard of the job %s", (key, findProblems) => {
  it("reports the job when only a copy of it is left as text", () => {
    const job = jobText(key);
    const copy = job.slice(job.indexOf("\n") + 1);
    const changed = edit(real, [job, ""]).replace(
      /^( {2}group: ).*\n/m,
      (_line, name) => `${String(name)}|\n${copy}`,
    );
    expect(findProblems(changed)[0]).toMatch(/^can hide a removed job: /);
  });

  it("reports a key hidden in a comment behind another line ending", () => {
    const missed = ["\r", "\x85", "\u2028", "\u2029"].filter((end) => {
      const hidden = `  ${key}:\n    # note${end}    continue-on-error: true\n`;
      const found = findProblems(edit(real, [`  ${key}:\n`, hidden]));
      return !/: continue-on-error: true$/.test(found.join("\n"));
    });
    expect(missed.map((end) => end.charCodeAt(0))).toEqual([]);
  });
});
