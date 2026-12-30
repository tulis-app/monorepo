import { stripVTControlCharacters } from "node:util";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import {
  createTestRepo,
  type TestRepo,
  repoTemplate,
} from "@tulis-app/testkit";
import { runCli } from "./run-cli.js";
import {
  firstPage,
  capture,
  checkPageText,
  repoForCheck,
  savedIndexCount,
} from "./test-support.js";

const repos: TestRepo[] = [];
afterEach(() => {
  for (const repo of repos.splice(0)) {
    repo.cleanup();
  }
});

const GUIDE = "docs/guides/guide-1.md";

/** `repoForCheck` with its prod docs already read. */
const prod = repoTemplate(async () => {
  const repo = await repoForCheck();
  await runCli(["check", GUIDE], capture(repo.dir).io);
  return repo;
});

/** The same, with guide 1 edited on the branch and checked once. */
const edited = repoTemplate(async () => {
  const repo = await prod.copy();
  await commitEdit(repo, { [GUIDE]: editedGuide() });
  await runCli(["check", GUIDE], capture(repo.dir).io);
  return repo;
});

afterAll(async () => {
  await edited.cleanup();
  await prod.cleanup();
});

async function checkRepo(
  extra?: Readonly<Record<string, string>>,
): Promise<TestRepo> {
  const repo =
    extra === undefined ? await prod.copy() : await repoForCheck(extra);
  repos.push(repo);
  return repo;
}

async function editedRepo(): Promise<TestRepo> {
  const repo = await edited.copy();
  repos.push(repo);
  return repo;
}

/** True when the temp folder treats names that differ only in case as one. */
function probeCaseInsensitive(): boolean {
  const folder = mkdtempSync(join(tmpdir(), "tulis-check-case-"));
  try {
    writeFileSync(join(folder, "CaseProbe.txt"), "x");
    return existsSync(join(folder, "caseprobe.txt"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const isCaseInsensitive = probeCaseInsensitive();

/**
 * Guide 1 as edited on the branch. Line 7 is an old "login" line that prod
 * already has; line 9 is new on the branch.
 */
function editedGuide(): string {
  return checkPageText("log in", [
    "Old drift: please login again.",
    "",
    "Then login to the app.",
    "",
  ]);
}

async function commitEdit(
  repo: TestRepo,
  files: Readonly<Record<string, string>>,
): Promise<void> {
  await repo.commit({
    message: "edit",
    files,
    date: new Date("2026-01-02T12:00:00Z"),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error("expected an object");
  }
  return value;
}

function asList(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error("expected a list");
  }
  return value;
}

function parseJson(text: string): Record<string, unknown> {
  return asRecord(JSON.parse(text));
}

function jsonFlags(text: string): Record<string, unknown>[] {
  return asList(firstPage(text)["flags"]).map(asRecord);
}

function flagLine(flag: Record<string, unknown>): unknown {
  return asRecord(asRecord(flag["range"])["start"])["line"];
}

describe("tulis check: flags", () => {
  it("flags a changed line in text and in JSON, with the exit code 0", async () => {
    const repo = await editedRepo();

    const text = capture(repo.dir);
    expect(await runCli(["check", GUIDE], text.io)).toBe(0);
    expect(text.stdout()).toContain("  Line 9 ");
    expect(text.stdout()).toContain('You wrote    "login"');
    expect(text.stdout()).toContain('House style  "log in"');
    expect(text.stdout()).toContain("Used in      7 of 7");
    expect(text.stdout()).toContain(
      'docs/guides/guide-2.md:5  "You log in first."',
    );

    const json = capture(repo.dir);
    expect(await runCli(["check", GUIDE, "--format", "json"], json.io)).toBe(0);
    expect(json.stderr()).toBe("");
    const flags = jsonFlags(json.stdout());
    expect(flags).toHaveLength(1);
    const flag = flags[0] ?? {};
    expect(flag["range"]).toEqual({
      start: { line: 9, col: 6 },
      end: { line: 9, col: 11 },
    });
    expect(flag["counts"]).toEqual({ "log in": 7 });
    const evidence = asList(flag["evidence"]).map(asRecord);
    expect(evidence.length).toBeGreaterThan(0);
    expect(evidence[0]?.["text"]).toBe("You log in first.");
  });

  it("shows the matched word in an example line that is longer than 100 characters", async () => {
    const lead =
      "Before anything else, read the notes for the whole team and then ";
    const long = `${lead}${lead}you log in to the portal and carry on with the rest of the work.`;
    expect(long.indexOf("log in")).toBeGreaterThan(100);
    const repo = await checkRepo({
      "docs/guides/guide-0.md": ["# Long line", "", long, ""].join("\n"),
    });
    await commitEdit(repo, { [GUIDE]: editedGuide() });

    const text = capture(repo.dir);
    expect(await runCli(["check", GUIDE], text.io)).toBe(0);
    const example = text
      .stdout()
      .split("\n")
      .find((line) => line.includes("guide-0.md:3  "));
    expect(example).toBeDefined();
    expect(example).toContain(':3  "...');
    expect(example).toContain("log in");
  });

  it("leaves out an old drift line with --scope changed and shows it with --scope file", async () => {
    const repo = await editedRepo();

    const changed = capture(repo.dir);
    expect(await runCli(["check", GUIDE, "--format", "json"], changed.io)).toBe(
      0,
    );
    expect(jsonFlags(changed.stdout()).map(flagLine)).toEqual([9]);

    const whole = capture(repo.dir);
    expect(
      await runCli(
        ["check", GUIDE, "--scope", "file", "--format", "json"],
        whole.io,
      ),
    ).toBe(0);
    expect(jsonFlags(whole.stdout()).map(flagLine)).toEqual([7, 9]);
  });

  it("says a page is new and shows every flag", async () => {
    const repo = await checkRepo();
    await commitEdit(repo, {
      "docs/guides/fresh.md": checkPageText("login", ["Then login again.", ""]),
    });
    const run = capture(repo.dir);
    expect(await runCli(["check", "docs/guides/fresh.md"], run.io)).toBe(0);
    expect(run.stdout()).toContain("New page, every line checked.");
    expect(run.stdout()).toContain("2 flags: ");
    expect(run.stdout()).toContain("  Line 5 ");
    expect(run.stdout()).toContain("  Line 7 ");
  });

  it("checks the whole page and warns when the branch has no merge base", async () => {
    const repo = await checkRepo();
    await repo.git(["checkout", "-q", "--orphan", "lonely"]);
    await commitEdit(repo, { [GUIDE]: editedGuide() });

    const text = capture(repo.dir);
    expect(await runCli(["check", GUIDE], text.io)).toBe(0);
    expect(text.stdout()).toContain("Whole page checked.");
    expect(text.stdout()).toContain("  Line 7 ");
    expect(text.stderr()).toContain("find where your branch left main");

    const json = capture(repo.dir);
    expect(await runCli(["check", GUIDE, "--format", "json"], json.io)).toBe(0);
    expect(json.stderr()).toBe("");
    const parsed = firstPage(json.stdout());
    expect(parsed["linesChecked"]).toBe("whole-page");
    expect(parsed["wholePageReason"]).toBe("no-merge-base");
    expect(JSON.stringify(parsed["warnings"])).toContain(
      "find where your branch left main",
    );
  });

  it("prints a warning on stderr for a bad ignore comment", async () => {
    const repo = await checkRepo();
    await commitEdit(repo, {
      [GUIDE]: checkPageText("log in", ["<!-- tulis-ignore-end -->", ""]),
    });
    const run = capture(repo.dir);
    expect(await runCli(["check", GUIDE], run.io)).toBe(0);
    expect(run.stderr()).toContain(
      "Line 7: tulis-ignore-end has no start, no effect.",
    );
  });

  it("prints the warning for a bad decisions file and still exits 0", async () => {
    const repo = await checkRepo({
      ".tulis/decisions/bad.yaml": "version: [\n",
    });
    await commitEdit(repo, { [GUIDE]: editedGuide() });
    const run = capture(repo.dir);
    expect(await runCli(["check", GUIDE], run.io)).toBe(0);
    expect(run.stderr()).toContain(".tulis/decisions/bad.yaml line 2:");
    expect(run.stdout()).toContain("  Line 9 ");
    expect(savedIndexCount(repo)).toBe(1);
  });
});

const ESC = String.fromCodePoint(0x1b);

/** Runs check on a repo with one flag and one warning, on the given streams. */
async function checkOnStreams(
  repo: TestRepo,
  terminals: { readonly stdout: boolean; readonly stderr: boolean },
): Promise<{ stdout: string; stderr: string }> {
  const run = capture(repo.dir);
  const written = { stdout: "", stderr: "" };
  const stream = (name: "stdout" | "stderr") => ({
    isTTY: terminals[name],
    write: (text: string) => {
      // The progress line is not part of what is being looked at.
      if (!text.startsWith("\r")) {
        written[name] += text;
      }
    },
  });
  const io = {
    ...run.io,
    env: {
      ...process.env,
      // Each of these would turn colour off, whatever machine runs the test.
      NO_COLOR: undefined,
      CI: undefined,
      GITHUB_ACTIONS: undefined,
      TERM: undefined,
    },
    stdout: stream("stdout"),
    stderr: stream("stderr"),
  };
  expect(await runCli(["check", GUIDE], io)).toBe(0);
  return written;
}

describe("tulis check: colour", () => {
  it("dims warnings after an empty line and judges each stream alone", async () => {
    const repo = await checkRepo({
      ".tulis/decisions/bad.yaml": "version: [\n",
    });
    await commitEdit(repo, { [GUIDE]: editedGuide() });
    // Fills the cache, so later runs print the same warnings.
    await checkOnStreams(repo, { stdout: false, stderr: false });

    const plain = await checkOnStreams(repo, { stdout: false, stderr: false });
    expect(plain.stdout).not.toContain(ESC);
    expect(plain.stderr).not.toContain(ESC);
    const [blank, warning] = plain.stderr.split("\n");
    expect(blank).toBe("");
    expect(warning).toContain(".tulis/decisions/bad.yaml line 2:");

    const errors = await checkOnStreams(repo, { stdout: false, stderr: true });
    expect(errors.stdout).toBe(plain.stdout);
    expect(errors.stderr).toContain(`\n${ESC}[2m${String(warning)}`);

    const output = await checkOnStreams(repo, { stdout: true, stderr: false });
    expect(output.stderr).toBe(plain.stderr);
    expect(output.stdout.startsWith(`${ESC}[1m${GUIDE}${ESC}[22m\n`)).toBe(
      true,
    );
    expect(stripVTControlCharacters(output.stdout)).toBe(plain.stdout);
  });
});

describe("tulis check: warnings", () => {
  it("warns on stderr when the cache entries of the example docs are gone, and exits 0", async () => {
    const repo = await editedRepo();
    // The first run fills the cache; the second, with the entries gone, can't
    // read the example docs.
    const first = capture(repo.dir);
    expect(await runCli(["check", GUIDE], first.io)).toBe(0);
    expect(first.stderr()).not.toContain("from the cache");
    const blobs = join(repo.dir, ".git", "tulis", "cache", "blobs");
    expect(readdirSync(blobs).length).toBeGreaterThan(0);
    rmSync(blobs, { recursive: true, force: true });

    const run = capture(repo.dir);
    expect(await runCli(["check", GUIDE], run.io)).toBe(0);
    expect(run.stderr()).toContain("from the cache");
    expect(run.stdout()).toContain("  Line 9 ");
  });
});

describe("tulis check: pages that are not checked", () => {
  it("exits 0 for a .txt file, an excluded page and a page over maxFileSize", async () => {
    const repo = await checkRepo({
      ".tulis/config.yaml":
        "version: 1\nmaxFileSize: 1KB\nexclude:\n  - docs/skip/**\n",
    });
    await commitEdit(repo, {
      "notes.txt": "hello\n",
      "docs/skip/page.md": checkPageText("login"),
      "docs/guides/big.md": `# Big\n\n${"word ".repeat(400)}\n`,
    });
    const expected: Record<string, string> = {
      "notes.txt": "Not checked: not a Markdown page.",
      "docs/skip/page.md": "Not checked: outside your docs set",
      "docs/guides/big.md": "1 KB",
    };
    for (const [file, line] of Object.entries(expected)) {
      const run = capture(repo.dir);
      expect(await runCli(["check", file], run.io)).toBe(0);
      expect(run.stdout()).toContain(line);
    }
  });
});

describe("tulis check: where it runs from", () => {
  it("works from a sub-folder with a relative path", async () => {
    const repo = await editedRepo();
    const run = capture(join(repo.dir, "docs", "guides"));
    expect(await runCli(["check", "guide-1.md"], run.io)).toBe(0);
    expect(run.stdout()).toContain("docs/guides/guide-1.md\n");
    expect(run.stdout()).toContain("  Line 9 ");
  });

  it.skipIf(!isCaseInsensitive)(
    "finds the page and its prod copy when the name is spelled in other case",
    async () => {
      const repo = await checkRepo();
      await commitEdit(repo, { [GUIDE]: editedGuide() });
      const run = capture(repo.dir);
      expect(
        await runCli(
          ["check", "DOCS/GUIDES/GUIDE-1.md", "--format", "json"],
          run.io,
        ),
      ).toBe(0);
      const parsed = firstPage(run.stdout());
      expect(parsed["file"]).toBe(GUIDE);
      // Seven, not eight: the page's own prod copy was taken out of the counts.
      expect(asRecord(jsonFlags(run.stdout())[0])["counts"]).toEqual({
        "log in": 7,
      });
    },
  );
});

describe("tulis check: a first read", () => {
  it("gives the same JSON as a later one, and nothing on stderr", async () => {
    // Nothing has read this repo yet, so it has no cache.
    const repo = await repoForCheck();
    repos.push(repo);
    await commitEdit(repo, { [GUIDE]: editedGuide() });
    const printed: unknown[] = [];
    for (const time of ["first", "later"]) {
      const run = capture(repo.dir, { tty: false });
      const code = await runCli(["check", GUIDE, "--format", "json"], run.io);
      expect(code, time).toBe(0);
      expect(run.stderr(), time).toBe("");
      printed.push({ ...parseJson(run.stdout()), elapsedMs: 0 });
    }
    expect(printed[0]).toEqual(printed[1]);
    expect(printed[0]).toMatchObject({ docsCompared: 8 });
  });
});

describe("tulis check: progress", () => {
  it("clears the progress line on a terminal, also on a first read", async () => {
    // Nothing has read this repo yet, so there is progress to show.
    const repo = await repoForCheck();
    repos.push(repo);
    await commitEdit(repo, { [GUIDE]: editedGuide() });
    const run = capture(repo.dir, { tty: true });
    expect(await runCli(["check", GUIDE, "--format", "json"], run.io)).toBe(0);
    expect(run.stderrWrites()).toContain("\r\u001b[K");
  });
});

const REWRITE_PAGE = "docs/guides/new-page.md";

const rewrite = repoTemplate(buildRewriteRepo);
afterAll(async () => {
  await rewrite.cleanup();
});

async function rewriteRepo(): Promise<TestRepo> {
  const repo = await rewrite.copy();
  repos.push(repo);
  return repo;
}

/**
 * Eight prod docs that all say "To begin, log in to the SAP portal." (and so
 * teach "SAP" as a product name and "log in" as the verb), on a branch that
 * adds a page with "login to the SAP portal to begin".
 */
async function buildRewriteRepo(): Promise<TestRepo> {
  const repo = await createTestRepo();
  const files: Record<string, string> = {
    ".tulis/variants.yaml":
      "version: 1\ngroups:\n  - id: log-in\n    kind: verb-noun\n    noun: login\n    verb: log in\n",
  };
  for (let i = 1; i <= 8; i++) {
    files[`docs/guides/guide-${String(i)}.md`] = [
      "# Set up the agent",
      "",
      "To begin, log in to the SAP portal.",
      "",
      `Then read part ${"x".repeat(i)} of the guide.`,
      "",
    ].join("\n");
  }
  await repo.commit({
    message: "prod docs",
    files,
    date: new Date("2026-01-01T12:00:00Z"),
  });
  await repo.createBranch("work");
  await repo.checkout("work");
  await commitEdit(repo, {
    [REWRITE_PAGE]: "# New page\n\nlogin to the SAP portal to begin\n",
  });
  await runCli(["check", REWRITE_PAGE], capture(repo.dir).io);
  return repo;
}

describe("tulis check: sentence rewrites", () => {
  it("shows the rewrite and its examples in text", async () => {
    const repo = await rewriteRepo();
    const text = capture(repo.dir);
    expect(await runCli(["check", REWRITE_PAGE], text.io)).toBe(0);
    const out = text.stdout();
    expect(out).toContain("Common sentence pattern");
    expect(out).toContain("    You wrote    login to the SAP portal to begin");
    expect(out).toContain(
      "    Suggestion   To begin, log in to the SAP portal.",
    );
    expect(out).toContain("    Used in      8 docs\n");
    expect(out).toContain("    Examples     ");
    expect(out).toContain('"To begin, log in to the SAP portal."');
    expect(out).toContain("  template.rewrite\n");
    expect(out.indexOf("Wording: Log in")).toBeLessThan(
      out.indexOf("Common sentence pattern"),
    );
  });

  it("gives the rewrite and the word suggestion in JSON", async () => {
    const repo = await rewriteRepo();
    const json = capture(repo.dir);
    expect(
      await runCli(["check", REWRITE_PAGE, "--format", "json"], json.io),
    ).toBe(0);
    const flags = jsonFlags(json.stdout());
    const word = flags.find((flag) => flag["checkId"] === "term.log-in.verb");
    expect(word?.["suggestion"]).toBe("log in");
    const rewrite = flags.find(
      (flag) => flag["checkId"] === "template.rewrite",
    );
    expect(rewrite).toMatchObject({
      name: "Common sentence pattern",
      found: "login to the SAP portal to begin",
      expected: "To begin, log in to the SAP portal.",
      suggestion: "To begin, log in to the SAP portal.",
      counts: { "To begin, {LOG_IN} to the {PRODUCT} portal.": 8 },
    });
    expect(asList(rewrite?.["evidence"]).length).toBeGreaterThan(0);
    expect(parseJson(json.stdout())["schemaVersion"]).toBe(1);
  });
});
