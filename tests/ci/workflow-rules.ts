// Rules for the CI guard. They check GitHub Actions workflow files line by
// line with simple regexes, because no YAML parser is allowed.

export interface WorkflowFinding {
  line: number; // 1-based
  text: string; // the trimmed line
}

// YAML also allows the key in quotes, with a space before the colon, or inside
// { }. The last is always reported, because its value ends with a bracket.
const USES_LINE = /^(?:- +|.*[{,] *)?["']?uses["']? *:(.*)$/;

// owner/repo or owner/repo/sub/path, then @ and a 40 character lowercase hex
// SHA, optionally quoted, optionally followed by spaces and a comment.
const PINNED_VALUE =
  /^(["']?)[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_./-]+)?@[0-9a-f]{40}\1(?: +#.*)?$/;

// YAML can write a permission in many ways (quotes, one line, several lines, an
// anchor), so the word itself is refused wherever it stands outside a comment.
const WRITE_WORD = /\bwrite\b/i;
// A comment after a value. A # after a quote may be text, so it is not cut off.
const END_COMMENT = /^([^"'#]*)[ \t]#.*$/;
// Text that spells a word another way ("wr\x69te", or a \ that joins two lines),
// or that this check and GitHub could read differently.
const HIDES_TEXT = /\\[xuU]|: *"[^"]*\\$|[^\t -~]/;

const TOP_LEVEL_BLOCK = /^permissions: *(?:#.*)?$/;
const TOP_LEVEL_READ_ALL = /^permissions: +(?:read-all|\{\})(?: +#.*)? *$/;

// The job and the steps that stop a dependency with a known problem.
const AUDIT_JOB = "Lint and audit";
const AUDIT_STEPS = [
  {
    name: "Audit production dependencies",
    command: "pnpm audit --prod --audit-level high",
  },
  {
    name: "Audit development tools",
    command: "pnpm audit --audit-level high",
  },
];
// A key that can skip a job, or let it pass although a command in it failed.
// A job that `needs` a failed or skipped one is skipped, and GitHub counts a
// skipped job as passed.
const LETS_FAILURE_PASS =
  /^["']?(?:if|continue-on-error|defaults|needs)["']? *:/;

// The job that runs the tests on the oldest git Tulis accepts.
const OLDEST_GIT_JOB = "Test (oldest git)";
// All its steps, in order. A step with a command must hold only that command.
const OLDEST_GIT_STEPS: readonly { name: string; command?: string }[] = [
  { name: "Check out the code" },
  { name: "Set up pnpm (version from package.json)" },
  { name: "Set up Node (version from .node-version)" },
  { name: "Install dependencies" },
  { name: "Cache the git 2.25.0 source" },
  { name: "Download the git 2.25.0 source (does nothing when cached)" },
  {
    name: "Check the git 2.25.0 source",
    command:
      'echo "c060291a3ffb43d7c99f4aa5c4d37d3751cf6bca683e7344ea407ea504d9a8d0  ' +
      '.cache/git-2.25.0.tar.xz" | sha256sum --check --strict',
  },
  { name: "Build git 2.25.0" },
  {
    name: "Use git 2.25.0 from here on",
    command: 'echo "$RUNNER_TEMP/oldest-git/bin" >> "$GITHUB_PATH"',
  },
  {
    name: "Check that git is 2.25.0",
    command: 'test "$(git --version)" = "git version 2.25.0"',
  },
  {
    name: "Run the engine and command tests",
    command: "pnpm exec vitest run packages",
  },
];
const OLDEST_GIT_JOB_KEY =
  /^(?:name: .*|runs-on: ubuntu-latest|timeout-minutes: .*|steps:)$/;
// A list of what may be there, because YAML can write a key such as `env` in
// many ways. A block of text (`name: |`) could hold a copy of a removed job.
const FILE_LINE = /^(?:name: \w+|(?:on|permissions|concurrency|jobs):)$/;
// Any mention counts, so one-line `with: { path: ... }` is caught too.
const PATH_KEY = /\bpath\b["']? *:/;
const CACHED_PATH = "path: .cache/git-2.25.0.tar.xz";

// YAML ends a line at a lone \r too, and YAML 1.1 at three more characters, so
// text after one of them is not hidden here.
function splitLines(text: string): string[] {
  return text.split(/\r\n|[\r\n\x85\u2028\u2029]/);
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/** The lines under `lines[start]`: those indented further than it. */
function blockUnder(lines: readonly string[], start: number): string[] {
  const indent = indentOf(lines[start] ?? "");
  const end = lines.findIndex(
    (line, index) => index > start && indentOf(line) <= indent,
  );
  return lines.slice(start + 1, end === -1 ? lines.length : end);
}

export function findUnpinnedActions(text: string): WorkflowFinding[] {
  const findings: WorkflowFinding[] = [];
  splitLines(text).forEach((raw, index) => {
    const trimmed = raw.trim();
    const match = USES_LINE.exec(trimmed);
    if (match === null) return;
    const value = (match[1] ?? "").trim();
    if (!PINNED_VALUE.test(value)) {
      findings.push({ line: index + 1, text: trimmed });
    }
  });
  return findings;
}

export function findWritePermissions(text: string): WorkflowFinding[] {
  const findings: WorkflowFinding[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const trimmed = raw.trim();
    const value = trimmed.startsWith("#")
      ? ""
      : trimmed.replace(END_COMMENT, "$1");
    if (WRITE_WORD.test(value) || HIDES_TEXT.test(raw)) {
      findings.push({ line: index + 1, text: trimmed });
    }
  });
  return findings;
}

export function hasTopLevelReadPermissions(text: string): boolean {
  return splitLines(text).some(
    (line) => TOP_LEVEL_BLOCK.test(line) || TOP_LEVEL_READ_ALL.test(line),
  );
}

/** The lines that are not blank or only a comment. */
function codeLines(text: string): string[] {
  return splitLines(text).filter((line) => {
    const trimmed = line.trim();
    return trimmed !== "" && !trimmed.startsWith("#");
  });
}

/** The lines of the job with this `name:`, or null when there is none. */
function findJob(lines: readonly string[], name: string): string[] | null {
  const nameAt = lines.findIndex(
    (line) => line.trimEnd() === `    name: ${name}`,
  );
  const jobAt = lines
    .slice(0, Math.max(nameAt, 0))
    .findLastIndex((line) => indentOf(line) === 2);
  return jobAt === -1 ? null : blockUnder(lines, jobAt);
}

/**
 * What is not a plain setting under the file's `concurrency:`. Its group can be
 * a text of many lines, which could hold a copy of a removed job.
 */
function findHiddenText(lines: readonly string[]): string[] {
  const at = lines.findIndex((line) => line.startsWith("concurrency:"));
  if (at === -1) return [];
  return blockUnder(lines, at)
    .filter((line) => indentOf(line) !== 2)
    .map((line) => `can hide a removed job: ${line.trim()}`);
}

/** The trimmed lines with exactly this indent. */
function linesAt(lines: readonly string[], indent: number): string[] {
  return lines
    .filter((line) => indentOf(line) === indent)
    .map((line) => line.trim());
}

/** What is wrong when a step holds more or less than these lines. */
function findBodyProblem(
  body: readonly string[],
  name: string,
  expected: readonly (string | RegExp)[],
): string | null {
  const same =
    body.length === expected.length &&
    expected.every((wanted, at) => {
      const line = body[at]?.trim() ?? "";
      return typeof wanted === "string" ? line === wanted : wanted.test(line);
    });
  const shown = expected.map((wanted) =>
    typeof wanted === "string" ? wanted : wanted.source,
  );
  return same ? null : `step "${name}" must hold only: ${shown.join("\n")}`;
}

/** What is wrong when a step holds more or less than its command. */
function findCommandProblem(
  body: readonly string[],
  name: string,
  command: string,
): string | null {
  return findBodyProblem(body, name, [`run: ${command}`]);
}

/**
 * Why a failed dependency audit might not fail the build. Each audit step must
 * hold its command and nothing else, so no `|| true`, `if:` or
 * `continue-on-error:` can be added to it.
 */
export function findAuditProblems(text: string): string[] {
  const lines = codeLines(text);
  const job = findJob(lines, AUDIT_JOB);
  if (job === null) return [`no job named "${AUDIT_JOB}"`];

  const problems = [
    ...findHiddenText(lines),
    ...[...linesAt(lines, 0), ...linesAt(job, 4)]
      .filter((line) => LETS_FAILURE_PASS.test(line))
      .map((line) => `can let a failed audit pass: ${line}`),
  ];
  for (const { name, command } of AUDIT_STEPS) {
    const at = job.findIndex((line) => line.trim() === `- name: ${name}`);
    const problem =
      at === -1
        ? `no step "${name}"`
        : findCommandProblem(blockUnder(job, at), name, command);
    if (problem !== null) problems.push(problem);
  }
  return problems;
}

/** The job's steps, each as its `- ` line and the lines under it. */
function stepsOf(job: readonly string[]): { title: string; body: string[] }[] {
  const all = blockUnder(job, job.indexOf("    steps:"));
  const indent = indentOf(all[0] ?? "");
  return all.flatMap((line, at) =>
    indentOf(line) === indent
      ? [{ title: line.trim(), body: blockUnder(all, at) }]
      : [],
  );
}

/** What is wrong when the job's steps are not these, in this order. */
function findStepListProblem(
  steps: readonly { title: string }[],
  names: readonly { name: string }[],
): string | null {
  const expected = names.map(({ name }) => `- name: ${name}`);
  return steps.map(({ title }) => title).join("\n") === expected.join("\n")
    ? null
    : `the steps must be exactly, in this order:\n${expected.join("\n")}`;
}

/** Settings for the whole file that reach into every job's steps. */
function findFileOverrides(lines: readonly string[]): string[] {
  return [
    ...linesAt(lines, 0)
      .filter((line) => !FILE_LINE.test(line))
      .map((line) => `can change or hide the test run: ${line}`),
    ...findHiddenText(lines),
  ];
}

/** Paths, other than the download's, that the job would keep or restore. */
function findOtherPaths(
  job: readonly string[],
  cached: string,
  download: string,
): string[] {
  return job
    .map((line) => line.trim())
    .filter((line) => PATH_KEY.test(line) && line !== cached)
    .map((line) => `only the downloaded ${download} may be cached: ${line}`);
}

/** What is wrong with the steps of the oldest git job. */
function findOldestGitStepProblems(job: readonly string[]): string[] {
  const steps = stepsOf(job);
  const order = findStepListProblem(steps, OLDEST_GIT_STEPS);
  if (order !== null) return [order];
  return OLDEST_GIT_STEPS.flatMap(({ name, command }, at) => {
    if (command === undefined) return [];
    return findCommandProblem(steps[at]?.body ?? [], name, command) ?? [];
  });
}

/**
 * Why the tests might not run on the oldest git, or might fail without failing
 * the build. The downloaded source must be checked before it is built, and only
 * that download may be cached: a cached build would skip the check.
 */
export function findOldestGitProblems(text: string): string[] {
  const lines = codeLines(text);
  const job = findJob(lines, OLDEST_GIT_JOB);
  if (job === null) return [`no job named "${OLDEST_GIT_JOB}"`];

  return [
    ...findFileOverrides(lines),
    ...linesAt(job, 4)
      .filter((line) => !OLDEST_GIT_JOB_KEY.test(line))
      .map((line) => `not allowed in the oldest git job: ${line}`),
    ...findOldestGitStepProblems(job),
    ...findOtherPaths(job, CACHED_PATH, "source"),
  ];
}

// The jobs that load the extension in a real VS Code: one on Linux and one on
// Windows, described alike.

interface Step {
  readonly name: string;
  /** Everything the step holds. */
  readonly body: readonly (string | RegExp)[];
}

interface Version {
  readonly label: string;
  readonly version: string;
  readonly sha256: string;
}

interface SmokeJob {
  readonly name: string;
  /** How the messages call the job. */
  readonly called: string;
  readonly keys: readonly string[];
  /** What the job's `defaults:` holds, for a job that has one. */
  readonly defaults?: readonly string[];
  readonly versions: readonly Version[];
  readonly cachedPath: string;
  readonly steps: readonly Step[];
}

/** Any commit of this action: the pin itself is checked for every workflow. */
const action = (name: string): RegExp =>
  new RegExp(`^uses: ${name}@[0-9a-f]{40}(?: +#.*)?$`);

const versionEnv = ["env:", "VERSION: ${{ matrix.version }}"];

/** The first steps, which the test job and both smoke jobs take alike. */
const SETUP_STEPS: readonly Step[] = [
  {
    name: "Check out the code",
    body: [action("actions/checkout"), "with:", "persist-credentials: false"],
  },
  {
    name: "Set up pnpm (version from package.json)",
    body: [action("pnpm/action-setup")],
  },
  {
    name: "Set up Node (version from .node-version)",
    body: [
      action("actions/setup-node"),
      "with:",
      "node-version-file: .node-version",
      "package-manager-cache: false",
    ],
  },
  {
    name: "Install dependencies",
    body: ["run: pnpm install --frozen-lockfile"],
  },
];

/** The steps up to the unpacked download, which both smoke jobs take alike. */
function downloadSteps(file: string, platform: string): Step[] {
  return [
    ...SETUP_STEPS,
    {
      name: "Type check (also builds what the window check needs)",
      body: ["run: pnpm typecheck"],
    },
    {
      name: "Cache the VS Code download",
      body: [
        action("actions/cache"),
        "with:",
        `path: ${file}`,
        "key: vscode-${{ matrix.sha256 }}",
      ],
    },
    {
      name: "Download VS Code (does nothing when cached)",
      body: [
        ...versionEnv,
        "run: |",
        "mkdir -p .cache",
        `test -f ${file} || curl --fail --silent --show-error ` +
          "--location --proto '=https' --proto-redir '=https' --retry 5 " +
          `--retry-all-errors --max-time 300 --output ${file} ` +
          `"https://update.code.visualstudio.com/$VERSION/${platform}/stable"`,
      ],
    },
    {
      name: "Check the VS Code download",
      body: [
        "env:",
        "SHA256: ${{ matrix.sha256 }}",
        `run: echo "$SHA256  ${file}" | sha256sum --check --strict`,
      ],
    },
  ];
}

const LINUX_SMOKE: SmokeJob = {
  name: "Smoke tests (${{ matrix.label }} VS Code)",
  called: "smoke job",
  keys: ["runs-on: ubuntu-latest", "timeout-minutes: 15"],
  versions: [
    {
      label: "oldest",
      version: "1.107.0",
      sha256:
        "9cf13545117c297dce550eb187795c608a6bdad1d6acbc8450daceb6e06cbdbd",
    },
    {
      label: "newer",
      version: "1.151.1",
      sha256:
        "c1deb877948ed2fc6245ed022871e965c75111387ca7a379006008d5386e8255",
    },
  ],
  cachedPath: ".cache/vscode.tar.gz",
  steps: [
    ...downloadSteps(".cache/vscode.tar.gz", "linux-x64"),
    {
      name: "Unpack VS Code",
      body: [
        "run: |",
        'mkdir "$RUNNER_TEMP/vscode"',
        'tar -xzf .cache/vscode.tar.gz -C "$RUNNER_TEMP/vscode" --strip-components=1',
      ],
    },
    {
      name: "Let Chrome's sandbox work",
      body: [
        "run: |",
        'sudo chown root:root "$RUNNER_TEMP/vscode/chrome-sandbox"',
        'sudo chmod 4755 "$RUNNER_TEMP/vscode/chrome-sandbox"',
      ],
    },
    {
      name: "Check that VS Code is the pinned version",
      body: [
        ...versionEnv,
        'run: test "$(jq -r .version "$RUNNER_TEMP/vscode/resources/app/product.json")" = "$VERSION"',
      ],
    },
    {
      name: "Check the extension in VS Code",
      body: [
        'run: TULIS_VSCODE="$RUNNER_TEMP/vscode/code" xvfb-run --auto-servernum ' +
          "--server-args='-screen 0 1280x960x24' pnpm check:extension",
      ],
    },
    {
      name: "Pack the extension",
      body: ['run: pnpm check:vsix --out "$RUNNER_TEMP/vsix"'],
    },
    {
      name: "Check the installed extension in VS Code",
      body: [
        'run: TULIS_VSCODE="$RUNNER_TEMP/vscode/code" xvfb-run --auto-servernum ' +
          "--server-args='-screen 0 1280x960x24' pnpm check:extension " +
          '--vsix "$RUNNER_TEMP/vsix/tulis.vsix"',
      ],
    },
  ],
};

const HEX = "$hex".repeat(10);

// The check starts on Windows only on GitHub's own machines, which it knows by
// settings GitHub makes. Every line of the job is pinned, so none sets them.
const WINDOWS_SMOKE: SmokeJob = {
  name: "Smoke tests on Windows (${{ matrix.label }} VS Code)",
  called: "Windows smoke job",
  keys: ["runs-on: windows-latest", "timeout-minutes: 20", "defaults:"],
  defaults: ["run:", "shell: bash"],
  versions: [
    {
      label: "oldest",
      version: "1.107.0",
      sha256:
        "9ff926a0cabc98e356f66d64c0e068cf1252caa841215e4d951c2301f7e74fa1",
    },
    {
      label: "newer",
      version: "1.151.1",
      sha256:
        "4e6ab3d7468ea9c0aeb743c81a38af44031605be9e410f62d6f830ed5e46d75a",
    },
  ],
  cachedPath: ".cache/vscode.zip",
  steps: [
    ...downloadSteps(".cache/vscode.zip", "win32-x64-archive"),
    {
      name: "Unpack VS Code",
      body: [
        "run: |",
        'mkdir "$RUNNER_TEMP/vscode"',
        '/c/Windows/System32/tar.exe -xf .cache/vscode.zip -C "$(cygpath -w "$RUNNER_TEMP/vscode")"',
      ],
    },
    {
      name: "Check that VS Code is the pinned version",
      body: [
        ...versionEnv,
        "run: |",
        "shopt -s nullglob",
        'root="$(cygpath -u "$RUNNER_TEMP/vscode")"',
        'hex="[0-9a-fA-F]"',
        `files=("$root"/resources/app/product.jso[n] "$root"/${HEX}/resources/app/product.json)`,
        'test "${#files[@]}" -eq 1',
        'test "$(jq -j .version "${files[0]}")" = "$VERSION"',
      ],
    },
    {
      name: "Check the extension in VS Code",
      body: [
        'run: TULIS_VSCODE="$(cygpath -w "$RUNNER_TEMP/vscode/Code.exe")" pnpm check:extension',
      ],
    },
    {
      name: "Pack the extension",
      body: ['run: pnpm check:vsix --out "$(cygpath -w "$RUNNER_TEMP/vsix")"'],
    },
    {
      name: "Check the installed extension in VS Code",
      body: [
        'run: TULIS_VSCODE="$(cygpath -w "$RUNNER_TEMP/vscode/Code.exe")" ' +
          'pnpm check:extension --vsix "$(cygpath -w "$RUNNER_TEMP/vsix/tulis.vsix")"',
      ],
    },
  ],
};

/** What is wrong with the two versions a job runs on. */
function findSmokeMatrixProblems(
  { versions }: SmokeJob,
  strategy: readonly string[],
): string[] {
  const entries = versions.map(({ label, version, sha256 }) => [
    `- label: ${label}`,
    `version: "${version}"`,
    `sha256: ${sha256}`,
  ]);
  const found = strategy.join("\n");
  const missing = entries.flatMap((entry, at) =>
    found.includes(entry.join("\n"))
      ? []
      : [
          `the matrix must keep the ${versions[at]?.label ?? ""} entry:\n${entry.join("\n")}`,
        ],
  );
  if (missing.length > 0) return missing;
  const expected = [
    "fail-fast: false",
    "matrix:",
    "include:",
    ...entries.flat(),
  ].join("\n");
  return found === expected
    ? []
    : [`the strategy must be exactly:\n${expected}`];
}

/** `engines` is what the extension's `engines.vscode` says. */
function findEngineProblems(
  strategy: readonly string[],
  engines: string,
): string[] {
  const lowest = /^\^(\d+\.\d+\.\d+)$/.exec(engines)?.[1];
  if (lowest === undefined) {
    return [`engines.vscode must be ^ and a whole version, not ${engines}`];
  }
  const at = strategy.indexOf("- label: oldest");
  const oldest = at === -1 ? undefined : strategy[at + 1];
  return oldest === `version: "${lowest}"`
    ? []
    : [
        `engines.vscode is ${engines}, so the oldest VS Code in the job must be ${lowest}`,
      ];
}

/** What is wrong when a job's steps are not exactly these. */
function findStepProblems(
  expected: readonly Step[],
  job: readonly string[],
): string[] {
  const steps = stepsOf(job);
  const order = findStepListProblem(steps, expected);
  if (order !== null) return [order];
  return expected.flatMap(({ name, body }, at) => {
    return findBodyProblem(steps[at]?.body ?? [], name, body) ?? [];
  });
}

/** The trimmed lines under the job's key, none when it has no such key. */
function underKey(job: readonly string[], key: string): string[] {
  const at = job.indexOf(`    ${key}`);
  return at === -1 ? [] : blockUnder(job, at).map((line) => line.trim());
}

/** What is wrong with the job's `defaults:`, where it may have one. */
function findDefaultsProblems(
  { defaults, called }: SmokeJob,
  job: readonly string[],
): string[] {
  if (defaults === undefined) return [];
  const expected = defaults.join("\n");
  return underKey(job, "defaults:").join("\n") === expected
    ? []
    : [`the defaults of the ${called} must be exactly:\n${expected}`];
}

function findSmokeJobProblems(
  description: SmokeJob,
  text: string,
  engines: string,
): string[] {
  const { name, called, keys, cachedPath } = description;
  const lines = codeLines(text);
  const job = findJob(lines, name);
  if (job === null) return [`no job named "${name}"`];
  const strategy = underKey(job, "strategy:");
  const allowed = [`name: ${name}`, ...keys, "strategy:", "steps:"];

  return [
    ...findFileOverrides(lines),
    ...lines
      .filter((line) => line.includes("--no-sandbox"))
      .map((line) => `the sandbox must stay on: ${line.trim()}`),
    ...linesAt(job, 4)
      .filter((line) => !allowed.includes(line))
      .map((line) => `not allowed in the ${called}: ${line}`),
    ...findDefaultsProblems(description, job),
    ...findSmokeMatrixProblems(description, strategy),
    ...findEngineProblems(strategy, engines),
    ...findStepProblems(description.steps, job),
    ...findOtherPaths(job, `path: ${cachedPath}`, "file"),
  ];
}

/**
 * Why the extension might not be checked in the pinned VS Code versions, or
 * might fail without failing the build.
 */
export function findSmokeProblems(text: string, engines: string): string[] {
  return findSmokeJobProblems(LINUX_SMOKE, text, engines);
}

/** The same for the job on Windows. */
export function findWindowsSmokeProblems(
  text: string,
  engines: string,
): string[] {
  return findSmokeJobProblems(WINDOWS_SMOKE, text, engines);
}

// The job that runs all tests and packs what is released, on every system.
const TEST_JOB = "Test (${{ matrix.os }})";
const TEST_JOB_KEYS = [
  `name: ${TEST_JOB}`,
  "strategy:",
  "runs-on: ${{ matrix.os }}",
  "timeout-minutes: 40",
  "steps:",
];
const TEST_STRATEGY = [
  "fail-fast: false",
  "matrix:",
  "os: [ubuntu-latest, windows-latest, macos-latest]",
].join("\n");
const TEST_STEPS: readonly Step[] = [
  ...SETUP_STEPS,
  { name: "Type check", body: ["run: pnpm typecheck"] },
  { name: "Run tests", body: ["run: pnpm test"] },
  { name: "Check the packages", body: ["run: pnpm check:packages"] },
  { name: "Check the VS Code package", body: ["run: pnpm check:vsix"] },
];

/**
 * Why the tests, the npm packages or the VS Code package might not be checked
 * on every system, or might fail without failing the build.
 */
export function findTestJobProblems(text: string): string[] {
  const lines = codeLines(text);
  const job = findJob(lines, TEST_JOB);
  if (job === null) return [`no job named "${TEST_JOB}"`];
  const keys = linesAt(job, 4);
  return [
    ...findFileOverrides(lines),
    ...keys
      .filter((line) => !TEST_JOB_KEYS.includes(line))
      .map((line) => `not allowed in the test job: ${line}`),
    ...TEST_JOB_KEYS.filter((line) => !keys.includes(line)).map(
      (line) => `the test job must keep: ${line}`,
    ),
    ...(underKey(job, "strategy:").join("\n") === TEST_STRATEGY
      ? []
      : [`the strategy must be exactly:\n${TEST_STRATEGY}`]),
    ...findStepProblems(TEST_STEPS, job),
  ];
}

// How the website is built and checked, for a pull request and for publishing.
const WEBSITE_STEPS: readonly string[] = [
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 10",
  "    env:",
  '      ASTRO_TELEMETRY_DISABLED: "1"',
  "    steps:",
  "      - name: Check out the code",
  "        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  "        with:",
  "          persist-credentials: false",
  "      - name: Set up pnpm (version from package.json)",
  "        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1",
  "      - name: Set up Node (version from .node-version)",
  "        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0",
  "        with:",
  "          node-version-file: .node-version",
  "          check-latest: true",
  "          package-manager-cache: false",
  "      - name: Install the website's dependencies",
  "        working-directory: site",
  "        run: pnpm install --frozen-lockfile",
  "      - name: Build the website",
  "        working-directory: site",
  "        run: pnpm build",
  "      - name: Audit the website's dependencies",
  "        working-directory: site",
  "        run: pnpm audit --audit-level high",
];

/**
 * Why the website's job might be skipped, or pass although a command in it
 * failed: it must hold these lines and no others.
 */
export function findWebsiteProblems(text: string): string[] {
  const lines = codeLines(text);
  const job = findJob(lines, "Website");
  if (job === null) return ['no job named "Website"'];
  const expected = ["    name: Website", ...WEBSITE_STEPS].join("\n");
  return [
    ...findFileOverrides(lines),
    ...(job.map((line) => line.trimEnd()).join("\n") === expected
      ? []
      : [`the website job must be exactly:\n${expected}`]),
  ];
}

// The only workflows that may write: they publish the website, the npm packages
// and the extension.
export const PUBLISH_FILE = "publish-site.yml";
export const RELEASE_FILE = "release-npm.yml";
export const EXTENSION_RELEASE_FILE = "release-extension.yml";

// The whole file, comments and blank lines left out. Its only trigger is a
// person, the build runs only on main, and the one job that may write holds one
// step and runs no code from the repo.
const PUBLISH_WORKFLOW: readonly string[] = [
  "name: Publish the website",
  "on:",
  "  workflow_dispatch:",
  "permissions:",
  "  contents: read",
  "concurrency:",
  "  group: pages",
  "  cancel-in-progress: false",
  "jobs:",
  "  build:",
  "    name: Build the website",
  "    if: github.ref == 'refs/heads/main'",
  ...WEBSITE_STEPS,
  "      - name: Keep the built website for publishing",
  "        uses: actions/upload-pages-artifact@184611a949513b20f61dfa428290541c8711cfdf # v5.0.1",
  "        with:",
  "          path: site/dist",
  "  publish:",
  "    name: Publish",
  "    needs: build",
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 10",
  "    permissions:",
  "      pages: write",
  "      id-token: write",
  "    environment:",
  "      name: github-pages",
  "      url: ${{ steps.deployment.outputs.page_url }}",
  "    steps:",
  "      - name: Publish to GitHub Pages",
  "        id: deployment",
  "        uses: actions/deploy-pages@368f82528645a54fb793d4d04e342629a3f51346 # v5.0.1",
];

// Its only trigger is a person, the packages are built only from main, and the
// one job that may write checks out nothing and holds no secret.
const RELEASE_WORKFLOW: readonly string[] = [
  "name: Release to npm",
  "on:",
  "  workflow_dispatch:",
  "permissions:",
  "  contents: read",
  "concurrency:",
  "  group: npm-release",
  "  cancel-in-progress: false",
  "jobs:",
  "  build:",
  "    name: Build and check the packages",
  "    if: github.ref == 'refs/heads/main'",
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 20",
  "    steps:",
  "      - name: Check out the code",
  "        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  "        with:",
  "          persist-credentials: false",
  "      - name: Set up pnpm (version from package.json)",
  "        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1",
  "      - name: Set up Node (version from .node-version)",
  "        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0",
  "        with:",
  "          node-version-file: .node-version",
  "          package-manager-cache: false",
  "      - name: Install dependencies",
  "        run: pnpm install --frozen-lockfile",
  "      - name: Type check (also builds the packages)",
  "        run: pnpm typecheck",
  "      - name: Audit production dependencies",
  "        run: pnpm audit --prod --audit-level high",
  "      - name: Pack and check the packages",
  '        run: pnpm check:packages --out "$RUNNER_TEMP/packages"',
  "      - name: Keep the checked packages for release",
  "        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2",
  "        with:",
  "          name: npm-packages",
  "          path: ${{ runner.temp }}/packages",
  "          if-no-files-found: error",
  "          retention-days: 7",
  "  publish:",
  "    name: Stage the release on npm",
  "    needs: build",
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 10",
  "    permissions:",
  "      id-token: write",
  "    environment: npm",
  "    steps:",
  "      - name: Fetch the checked packages",
  "        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2",
  "        with:",
  "          name: npm-packages",
  "      - name: Set up Node",
  "        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0",
  "        with:",
  '          node-version: "24.24.0"',
  "          package-manager-cache: false",
  "      - name: Stage the engine",
  "        run: npm stage publish ./pena.tgz --ignore-scripts --access public",
  "      - name: Stage the command",
  "        run: npm stage publish ./cli.tgz --ignore-scripts --access public",
];

// Its only trigger is a person, the extension is packed only from main, and
// the two jobs that may ask for the identity wait for approval, run no script
// of the repo and publish the checked file.
const EXTENSION_RELEASE_WORKFLOW: readonly string[] = [
  "name: Release the extension",
  "on:",
  "  workflow_dispatch:",
  "permissions:",
  "  contents: read",
  "concurrency:",
  "  group: extension-release",
  "  cancel-in-progress: false",
  "jobs:",
  "  build:",
  "    name: Build and check the extension",
  "    if: github.ref == 'refs/heads/main'",
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 20",
  "    steps:",
  "      - name: Check out the code",
  "        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  "        with:",
  "          persist-credentials: false",
  "      - name: Set up pnpm (version from package.json)",
  "        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1",
  "      - name: Set up Node (version from .node-version)",
  "        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0",
  "        with:",
  "          node-version-file: .node-version",
  "          package-manager-cache: false",
  "      - name: Install dependencies",
  "        run: pnpm install --frozen-lockfile",
  "      - name: Type check",
  "        run: pnpm typecheck",
  "      - name: Audit production dependencies",
  "        run: pnpm audit --prod --audit-level high",
  "      - name: Audit development tools",
  "        run: pnpm audit --audit-level high",
  "      - name: Pack and check the extension",
  '        run: pnpm check:vsix --out "$RUNNER_TEMP/vsix"',
  "      - name: Keep the checked extension for release",
  "        uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2",
  "        with:",
  "          name: vscode-extension",
  "          path: ${{ runner.temp }}/vsix/tulis.vsix",
  "          if-no-files-found: error",
  "          retention-days: 7",
  "  marketplace:",
  "    name: Publish to the VS Code Marketplace",
  "    needs: build",
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 10",
  "    permissions:",
  "      contents: read",
  "      id-token: write",
  "    environment: extension-shops",
  "    steps:",
  "      - name: Check out the code",
  "        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  "        with:",
  "          persist-credentials: false",
  "      - name: Set up pnpm (version from package.json)",
  "        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1",
  "      - name: Set up Node (version from .node-version)",
  "        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0",
  "        with:",
  "          node-version-file: .node-version",
  "          package-manager-cache: false",
  "      - name: Install the publishing tool",
  "        run: pnpm install --frozen-lockfile --ignore-scripts",
  "      - name: Fetch the checked extension",
  "        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2",
  "        with:",
  "          name: vscode-extension",
  "          path: ${{ runner.temp }}/vsix",
  "      - name: Publish to the VS Code Marketplace",
  '        run: ./node_modules/.bin/vsce publish --oidc --packagePath "$RUNNER_TEMP/vsix/tulis.vsix"',
  "  open-vsx:",
  "    name: Publish to Open VSX",
  "    needs: build",
  "    runs-on: ubuntu-latest",
  "    timeout-minutes: 10",
  "    permissions:",
  "      contents: read",
  "      id-token: write",
  "    environment: extension-shops",
  "    steps:",
  "      - name: Check out the code",
  "        uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
  "        with:",
  "          persist-credentials: false",
  "      - name: Set up pnpm (version from package.json)",
  "        uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1",
  "      - name: Set up Node (version from .node-version)",
  "        uses: actions/setup-node@949feb2413d6458794dcd2491c4babbbce0c15c1 # v7.1.0",
  "        with:",
  "          node-version-file: .node-version",
  "          package-manager-cache: false",
  "      - name: Install the publishing tool",
  "        run: pnpm install --frozen-lockfile --ignore-scripts",
  "      - name: Fetch the checked extension",
  "        uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2",
  "        with:",
  "          name: vscode-extension",
  "          path: ${{ runner.temp }}/vsix",
  "      - name: Publish to Open VSX",
  '        run: ./node_modules/.bin/ovsx publish "$RUNNER_TEMP/vsix/tulis.vsix" --trusted-publishing',
];

/** The reviewed text of each workflow that may write. */
const REVIEWED = new Map([
  [PUBLISH_FILE, { name: "PUBLISH_WORKFLOW", lines: PUBLISH_WORKFLOW }],
  [RELEASE_FILE, { name: "RELEASE_WORKFLOW", lines: RELEASE_WORKFLOW }],
  [
    EXTENSION_RELEASE_FILE,
    { name: "EXTENSION_RELEASE_WORKFLOW", lines: EXTENSION_RELEASE_WORKFLOW },
  ],
]);

/** Why a publishing workflow is not exactly the one that was reviewed. */
export function findPublishProblems(
  text: string,
  file = PUBLISH_FILE,
): string[] {
  const reviewed = REVIEWED.get(file);
  if (reviewed === undefined) return [`${file} may not publish anything.`];
  // A character that GitHub may read as a new line, or not, could hide a line.
  if (/[^\n -~]/.test(text.replaceAll("\r\n", "\n"))) {
    return [`${file} may hold only plain ASCII text, and no tabs.`];
  }
  const lines = codeLines(text).map((line) => line.trimEnd());
  const length = Math.max(lines.length, reviewed.lines.length);
  for (let at = 0; at < length; at += 1) {
    if (lines[at] === reviewed.lines[at]) continue;
    return [
      `${file} is not as reviewed: expected ` +
        `"${reviewed.lines[at]?.trim() ?? "no more lines"}", found ` +
        `"${lines[at]?.trim() ?? "no more lines"}". Put the line back, or ` +
        `change ${reviewed.name} in tests/ci/workflow-rules.ts in the same ` +
        "change, so that a person reviews it.",
    ];
  }
  return [];
}

/**
 * Write permissions a workflow may not have. A publishing workflow may have
 * those of its publishing jobs, and only while the whole file is as reviewed.
 */
export function findForbiddenWrites(
  file: string,
  text: string,
): WorkflowFinding[] {
  return findPublishProblems(text, file).length === 0
    ? []
    : findWritePermissions(text);
}
