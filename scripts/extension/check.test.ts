import { readFileSync } from "node:fs";
import { join, win32 } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APPLIED,
  canKeepApart,
  cleanEnv,
  CLICK_CHECKS,
  CLICK_FIXED_TEXT,
  CLICK_TEXT,
  clickRows,
  judgeApplied,
  judgeHighlight,
  judgeListed,
  judgeOffered,
  judgeUndone,
  judgeWent,
  parseClickState,
  type Mark,
  COMMANDS,
  DRIFT_FLAGS,
  DRIFT_TEXT,
  exitCodeFor,
  findLogErrors,
  findVsCode,
  FIX_FLAGS,
  FIX_TEXT,
  judgeActions,
  judgeCache,
  judgeFolders,
  judgeProblems,
  judgeReport,
  judgeTerm,
  judgeWholePage,
  REPORT_TITLE,
  judgeFix,
  judgeHovers,
  judgeMoves,
  judgePanel,
  judgeQuiet,
  fixCounts,
  judgeCounted,
  judgeDiscard,
  judgeReview,
  judgeUndo,
  REVIEW_TEXT,
  MOVES,
  tulisHover,
  judgeClean,
  judgeDrift,
  judgeEvidence,
  judgeGivenPage,
  judgeLearned,
  judgeNothingRan,
  judgeSaved,
  judgeValidateBeforeTrust,
  parseFlags,
  launchArgs,
  learnedLine,
  launchEnv,
  oneLine,
  parseReport,
  PAUSED_LINE,
  renameCommands,
  findProductFile,
  inLineEndings,
  windowsStopCommand,
  PROFILE_SETTINGS,
  renderTable,
  WINDOW_CHECKS,
  windowRows,
  type Validation,
} from "./check-parts.ts";

const MAC = "/Applications/Visual Studio Code.app/Contents/MacOS";

/** The names of the cases that pass, where none should. */
const passing = <T>(
  cases: Readonly<Record<string, T>>,
  passes: (given: T) => boolean,
): string[] =>
  Object.entries(cases)
    .filter(([, given]) => passes(given))
    .map(([name]) => name);

/**
 * Makes one change at a time to facts that pass. Each change stands next to
 * what the judge must then say, and is shown when the judge says otherwise.
 */
function expectFaults<Facts extends object>(
  judge: (facts: Facts) => { ok: boolean; detail: string },
  good: NoInfer<Facts>,
  faults: readonly (readonly [Partial<NoInfer<Facts>>, unknown])[],
): void {
  for (const [change, told] of faults) {
    const { ok, detail } = judge({ ...good, ...change });
    const shown = JSON.stringify(change, (_key, value: unknown) =>
      value === undefined ? "undefined" : value,
    );
    expect.soft(ok ? `passed: ${detail}` : detail, shown).toEqual(told);
  }
}

describe("findVsCode", () => {
  const find = (
    platform: NodeJS.Platform,
    env: NodeJS.ProcessEnv,
    there: readonly string[],
  ) => findVsCode({ platform, env, exists: (path) => there.includes(path) });

  it("takes TULIS_VSCODE, and nothing else when it is set", () => {
    const usual = `${MAC}/Code`;
    const chosen = { TULIS_VSCODE: "/x/code" };
    expect(find("darwin", chosen, ["/x/code", usual])).toBe("/x/code");
    expect(find("darwin", { TULIS_VSCODE: "/gone" }, [usual])).toBeUndefined();
    expect(find("darwin", { TULIS_VSCODE: "" }, [usual])).toBe(usual);
  });

  it("looks in the usual places of each system", () => {
    const both = [`${MAC}/Code`, `${MAC}/Electron`];
    expect(find("darwin", {}, both)).toBe(`${MAC}/Code`);
    expect(find("darwin", {}, both.slice(1))).toBe(`${MAC}/Electron`);
    const linux = ["/usr/bin/code", "/usr/share/code/code"];
    expect(find("linux", {}, linux)).toBe("/usr/share/code/code");
    const env = {
      LOCALAPPDATA: "C:\\Users\\a\\AppData\\Local",
      ProgramFiles: "C:\\Program Files",
    };
    const code = ["Microsoft VS Code", "Code.exe"];
    const user = win32.join(env.LOCALAPPDATA, "Programs", ...code);
    const all = win32.join(env.ProgramFiles, ...code);
    expect(find("win32", env, [user, all])).toBe(user);
    expect(find("win32", env, [all])).toBe(all);
    expect(find("win32", {}, [all])).toBeUndefined();
  });
});

describe("launchArgs", () => {
  const paths = {
    extension: "/r/ext",
    tests: "/t/window.cjs",
    userData: "/t/u",
    extensions: "/t/e",
    sharedData: "/t/s",
    agentPlugins: "/t/a",
    folder: "/t/repo",
  };
  const args = launchArgs({ ...paths, trust: "untrusted" });

  it("uses only throwaway folders and opens the sample last", () => {
    expect(args).toEqual([
      "--extensionDevelopmentPath=/r/ext",
      "--extensionTestsPath=/t/window.cjs",
      "--user-data-dir=/t/u",
      "--extensions-dir=/t/e",
      "--shared-data-dir=/t/s",
      "--agent-plugins-dir=/t/a",
      "--use-inmemory-secretstorage",
      "--disable-updates",
      "--skip-welcome",
      "--skip-release-notes",
      "/t/repo",
    ]);
  });

  // DevTools goes over file descriptors, never over a port.
  it("adds the trust switch and the DevTools pipe only when asked", () => {
    const off = "--disable-workspace-trust";
    const pipe = "--remote-debugging-pipe";
    const before = args.slice(0, -1);
    expect(launchArgs({ ...paths, trust: "trusted" })).toEqual([
      ...before,
      off,
      "/t/repo",
    ]);
    expect(launchArgs({ ...paths, trust: "untrusted", pipe: true })).toEqual([
      ...before,
      pipe,
      "/t/repo",
    ]);
    expect(launchArgs({ ...paths, trust: "trusted", pipe: true })).toEqual([
      ...before,
      pipe,
      off,
      "/t/repo",
    ]);
  });
});

describe("the new VS Code's environment", () => {
  it("drops what a running VS Code sets and uses the throwaway folder", () => {
    const own = {
      PATH: "/bin",
      MY_VSCODE_NOTE: "keep",
      ELECTRON_RUN_AS_NODE: "1",
      VSCODE_IPC_HOOK: "x",
      vscode_pid: "2",
      VSCODE_PORTABLE: "/mine",
      VSCODE_APPDATA: "/mine",
      COPILOT_HOME: "/mine",
    };
    const kept = { PATH: "/bin", MY_VSCODE_NOTE: "keep" };
    expect(cleanEnv(own)).toEqual({ ...kept, COPILOT_HOME: "/mine" });
    expect(launchEnv(own, "/t")).toEqual({
      ...kept,
      VSCODE_PORTABLE: "/t",
      COPILOT_HOME: join("/t", "copilot"),
    });
  });
});

describe("the throwaway settings", () => {
  it("turn off everything that calls out or writes elsewhere", () => {
    expect(PROFILE_SETTINGS).toEqual({
      "telemetry.telemetryLevel": "off",
      "update.mode": "none",
      "update.showReleaseNotes": false,
      "workbench.enableExperiments": false,
      "extensions.autoUpdate": false,
      "extensions.autoCheckUpdates": false,
      "chat.disableAIFeatures": true,
    });
  });
});

describe("canKeepApart", () => {
  const product = JSON.stringify({ dataFolderName: ".vscode" });
  const installed = JSON.stringify({
    dataFolderName: ".vscode",
    target: "user",
  });

  const github = {
    GITHUB_ACTIONS: "true",
    RUNNER_ENVIRONMENT: "github-hosted",
  };

  it("allows a build that keeps to the portable folder", () => {
    expect(canKeepApart("darwin", product, {})).toBe(true);
    expect(canKeepApart("linux", product, {})).toBe(true);
    expect(canKeepApart("win32", product, github)).toBe(true);
  });

  it("refuses Windows anywhere but GitHub's own machines", () => {
    const environments = {
      "neither setting": {},
      "GITHUB_ACTIONS alone": { GITHUB_ACTIONS: "true" },
      "RUNNER_ENVIRONMENT alone": { RUNNER_ENVIRONMENT: "github-hosted" },
      "GITHUB_ACTIONS as TRUE": { ...github, GITHUB_ACTIONS: "TRUE" },
      "GITHUB_ACTIONS as 1": { ...github, GITHUB_ACTIONS: "1" },
      "GITHUB_ACTIONS empty": { ...github, GITHUB_ACTIONS: "" },
      "RUNNER_ENVIRONMENT empty": { ...github, RUNNER_ENVIRONMENT: "" },
      "a space after true": { ...github, GITHUB_ACTIONS: "true " },
      "a person's own runner": {
        ...github,
        RUNNER_ENVIRONMENT: "self-hosted",
      },
      "another case": { ...github, RUNNER_ENVIRONMENT: "GitHub-Hosted" },
    };
    expect(
      passing<NodeJS.ProcessEnv>(environments, (env) =>
        canKeepApart("win32", product, env),
      ),
    ).toEqual([]);
  });

  it("refuses a build without a sound product file of its own", () => {
    const builds = {
      "ignores the portable folder": ["linux", installed],
      "is installed, on GitHub's Windows": ["win32", installed],
      "has no product file": ["darwin", undefined],
      "has none, on GitHub's Windows": ["win32", undefined],
      "has a product file that can't be read": ["darwin", "{"],
      "has a product file of something else": ["darwin", "{}"],
    } as const;
    expect(
      passing<readonly [NodeJS.Platform, string | undefined]>(
        builds,
        ([platform, text]) => canKeepApart(platform, text, github),
      ),
    ).toEqual([]);
  });
});

describe("findProductFile", () => {
  const none = () => [];
  const find = (program: string, platform: NodeJS.Platform) =>
    findProductFile({
      program,
      platform,
      foldersIn: none,
      exists: () => false,
    })?.replaceAll("\\", "/");

  it("looks next to the program on macOS and Linux", () => {
    expect(find(`${MAC}/Code`, "darwin")).toBe(
      "/Applications/Visual Studio Code.app/Contents/Resources/app/product.json",
    );
    expect(find("/usr/share/code/code", "linux")).toBe(
      "/usr/share/code/resources/app/product.json",
    );
  });

  const folder = "C:\\vscode";
  const fileIn = (...build: string[]): string =>
    win32.join(folder, ...build, "resources", "app", "product.json");

  /** On Windows, with these folders beside the program and these files. */
  const onWindows = (folders: readonly string[], files: readonly string[]) => {
    const looked: string[] = [];
    const found = findProductFile({
      program: win32.join(folder, "Code.exe"),
      platform: "win32",
      foldersIn: (asked) => {
        looked.push(asked);
        return folders;
      },
      exists: (path) => files.includes(path),
    });
    expect(looked).toEqual([folder]);
    return found;
  };

  it("finds it in the program's own folder or a build's on Windows", () => {
    expect(onWindows(["resources", "bin"], [fileIn()])).toBe(fileIn());
    for (const build of ["5333c1dd67", "ABCDEF0123"]) {
      expect(onWindows(["bin", build], [fileIn(build)])).toBe(fileIn(build));
    }
  });

  it("chooses nothing when there are two, or none to trust", () => {
    const one = "5333c1dd67";
    const two = "0123456789";
    expect(onWindows([one], [fileIn(), fileIn(one)])).toBeUndefined();
    expect(onWindows([one, two], [fileIn(one), fileIn(two)])).toBeUndefined();
    expect(onWindows([one], [])).toBeUndefined();
    for (const name of [
      "5333c1dd6",
      "5333c1dd678",
      "5333c1dd6g",
      "resources.old",
    ]) {
      expect(onWindows([name], [fileIn(name)]), name).toBeUndefined();
    }
  });
});

describe("windowsStopCommand", () => {
  it("takes taskkill from Windows' own folder, never a relative one", () => {
    for (const name of ["SystemRoot", "SYSTEMROOT"]) {
      expect(windowsStopCommand(42, { [name]: "D:\\Win" })).toEqual({
        file: "D:\\Win\\System32\\taskkill.exe",
        args: ["/PID", "42", "/T", "/F"],
      });
    }
    for (const env of [{}, { SystemRoot: "" }, { SystemRoot: "Windows" }]) {
      expect(windowsStopCommand(1, env).file, JSON.stringify(env)).toBe(
        "C:\\Windows\\System32\\taskkill.exe",
      );
    }
  });
});

describe("findLogErrors", () => {
  const at = "2026-01-01 10:00:00.000";

  it("finds only errors that name Tulis, with their stack lines", () => {
    const log = [
      `${at} [info] Activating tulis-app.tulis`,
      `${at} [warning] tulis`,
      `${at} [error] Activating extension tulis-app.tulis failed`,
      `${at} [error] Error: boom`,
      "    at activate (/x/packages/vscode/dist/bundle/extension.js:1:1)",
      `${at} [error] Something else broke`,
      `${at} [error] git failed in /tmp/tulis-testkit-1/repo`,
    ].join("\r\n");
    const found = findLogErrors(log, ["/tmp/tulis-testkit-1/repo"]);
    expect(found).toEqual([
      expect.stringContaining("failed"),
      expect.stringContaining("boom"),
    ]);
    expect(findLogErrors(log, [])).toHaveLength(3);
  });
});

const passedIn = (trust: "untrusted" | "trusted") =>
  WINDOW_CHECKS[trust].map((name) => ({ name, ok: true, detail: "" }));
const passed = passedIn("untrusted");
const whole = {
  done: true,
  vscode: "1.0.0",
  node: "22.0.0",
  trusted: false,
  checks: passed,
};

describe("the result file", () => {
  it.each([
    ["untrusted", false],
    ["trusted", true],
  ] as const)(
    "passes the %s run when every check is there and passed",
    (trust, trusted) => {
      const report = { ...whole, trusted, checks: passedIn(trust) };
      const rows = windowRows(parseReport(JSON.stringify(report)), trust);
      expect(rows).toHaveLength(WINDOW_CHECKS[trust].length + 2);
      expect(exitCodeFor(rows)).toBe(0);
    },
  );

  it.each([
    ["untrusted", true],
    ["trusted", false],
  ] as const)(
    "fails the %s run when the folder's trust is the other way",
    (trust, trusted) => {
      const report = { ...whole, trusted, checks: passedIn(trust) };
      const rows = windowRows(parseReport(JSON.stringify(report)), trust);
      expect(rows.filter((row) => !row.ok).map((row) => row.name)).toEqual([
        `VS Code says the folder is ${trust}`,
      ]);
    },
  );

  it("asks each run for its own checks", () => {
    const rows = windowRows(parseReport(JSON.stringify(whole)), "trusted");
    expect(rows.filter((row) => !row.ok).map((row) => row.name)).toEqual([
      "Learns from the sample pages",
      "Validate finds the drift",
      "Validate checks the page it is given",
      "Validate leaves other pages alone",
      "Hover says what each flag is",
      "Quick fixes are offered where there is a fix",
      "Next and previous move between flags",
      "Evidence shows examples from the docs",
      "A fix is checked again, and undone",
      "Review all fixes puts in the ticked ones",
      "One undo takes the reviewed set back",
      "Discarding the review changes nothing",
      "Reviewed fixes are counted",
      "Dismissals and answers are saved",
      "A chosen term turns the flag round",
      "A folder that can't be checked says why",
      "The report page opens and answers",
      "The Problems panel lists the flags when asked",
      "The whole page is flagged when asked",
      "The cache is cleared and rebuilt",
      "Engine indexes the sample pages",
      "VS Code says the folder is trusted",
      "Window finished its checks",
    ]);
    expect(WINDOW_CHECKS.untrusted).not.toContain(
      "Engine indexes the sample pages",
    );
    expect(WINDOW_CHECKS.untrusted).not.toContain(
      "Dismissals and answers are saved",
    );
  });

  it("times the start last, and fails a run that timed it early", () => {
    for (const names of Object.values(WINDOW_CHECKS)) {
      expect(names.at(-1)).toBe("Starts within 200 ms");
    }
    const checks = [...passed.slice(-1), ...passed.slice(0, -1)];
    const report = parseReport(JSON.stringify({ ...whole, checks }));
    const rows = windowRows(report, "untrusted");
    expect(rows.filter((row) => !row.ok).map((row) => row.name)).toEqual([
      "Window finished its checks",
    ]);
  });

  it("fails a result that is missing, broken or unfinished", () => {
    const failed = [{ ...passed[0], ok: false }, ...passed.slice(1)];
    const results = {
      missing: undefined,
      "cut short": JSON.stringify(whole).slice(0, -5),
      "not a result": "[]",
      "a broken row": JSON.stringify({ ...whole, checks: [{}] }),
      "never finished": JSON.stringify({ ...whole, done: false }),
      "lacks a check": JSON.stringify({ ...whole, checks: passed.slice(1) }),
      "a failed check": JSON.stringify({ ...whole, checks: failed }),
    };
    expect(
      passing<string | undefined>(results, (text) => {
        const report = text === undefined ? undefined : parseReport(text);
        return exitCodeFor(windowRows(report, "untrusted")) === 0;
      }),
    ).toEqual([]);
    expect(exitCodeFor([])).toBe(1);
  });
});

const entry = (text: string): string =>
  `2026-01-01 10:00:00.000 [info] ${text}`;

describe("the line saying what was learned", () => {
  const line = entry("repo: learned from 6 docs in 1.2 s.");

  it("is found for the right number of docs", () => {
    const log = [entry("Tulis 0.0.0 started"), line, ""].join("\r\n");
    expect(learnedLine(log, 6)).toBe(line);
    expect(judgeLearned(log, 6)).toEqual({ ok: true, detail: line });
  });

  it("is not found for another number, a failure or a lookalike folder", () => {
    const logs = {
      "another number": entry("repo: learned from 16 docs in 1.2 s."),
      nothing: "",
      "a failure": entry("repo: couldn't find the main branch."),
      "a folder named like it": entry(
        "x: learned from 6 docs in 1.2 s.: couldn't find the main branch.",
      ),
    };
    expect(
      passing<string>(
        logs,
        (log) => learnedLine(log, 6) !== undefined || judgeLearned(log, 6).ok,
      ),
    ).toEqual([]);
  });

  it("shows how the log ends when it is missing", () => {
    const log = `${entry("one")}\n${entry("repo: not a git repo")}\n`;
    expect(judgeLearned(log, 6).detail).toContain("repo: not a git repo");
    expect(judgeLearned(undefined, 6).detail).toContain("not found");
  });
});

describe("nothing runs before trust", () => {
  const paused = entry(PAUSED_LINE);
  const quiet = { trusted: false, hasIndexFolder: false, log: paused };

  it("passes only when Tulis said it was paused, and did nothing", () => {
    expect(judgeNothingRan(quiet)).toEqual({ ok: true, detail: "" });
    const learned = entry("repo: learned from 6 docs in 1.0 s.");
    expectFaults(judgeNothingRan, quiet, [
      [{ trusted: true }, "The folder is trusted."],
      [{ hasIndexFolder: true }, "The repo has a .git/tulis folder."],
      [{ log: undefined }, "Tulis's log was not found, or can't be read."],
      [{ log: entry("started") }, "The log has no paused line."],
      [{ log: `${paused}\n${learned}` }, "Tulis learned from docs."],
    ]);
  });
});

describe("the flag panel", () => {
  it("passes only when Show Flags answers true", () => {
    expect(judgePanel(true)).toEqual({ ok: true, detail: "" });
    for (const answer of [false, undefined, "true"]) {
      expect(judgePanel(answer).ok).toBe(false);
    }
  });
});

describe("the timed copy's command names", () => {
  const showLog = 'registerCommand("tulis.showLog", show);';
  const validate = 'registerCommand("tulis.validate", run);';
  const others = COMMANDS.slice(2)
    .map((command) => `registerCommand("${command}", run);`)
    .join("\n");
  const item = 'item.command = "tulis.validate";';

  it("are all changed, everywhere, and nothing else is", () => {
    const starter = `a("tulis.driftBorder");\n${showLog}\n${validate}\n${item}\n${others}`;
    expect(renameCommands(starter)).toBe(
      `a("tulis.driftBorder");\nregisterCommand("tulis.showLogTimed", show);\nregisterCommand("tulis.validateTimed", run);\nitem.command = "tulis.validateTimed";\n${COMMANDS.slice(
        2,
      )
        .map((command) => `registerCommand("${command}Timed", run);`)
        .join("\n")}`,
    );
  });

  it("are refused when one is not in the starter", () => {
    expect(() => renameCommands(validate)).toThrow(
      "tulis.showLog is not in the starter",
    );
    expect(() => renameCommands(showLog)).toThrow(
      "tulis.validate is not in the starter",
    );
  });

  it("include the view, which can be given a provider once only", () => {
    const view = 'register("tulis.flags", provider);';
    const focus = 'run("tulis.flags.focus");';
    const starter = `${showLog}\n${validate}\n${others}\n${view}\n${focus}`;
    const renamed = renameCommands(starter);
    expect(renamed).toContain('register("tulis.flagsTimed", provider);');
    expect(renamed).toContain(focus);
  });

  it("are the manifest's commands, and the one a quick fix runs", () => {
    const manifest: unknown = JSON.parse(
      readFileSync(
        new URL("../../packages/vscode/package.json", import.meta.url),
        "utf8",
      ),
    );
    expect(manifest).toMatchObject({
      contributes: {
        commands: COMMANDS.filter(
          (command) =>
            command !== "tulis.recheckAfterFix" &&
            command !== "tulis.showEvidence",
        ).map((command) => ({ command })),
      },
    });
  });
});

describe("the table", () => {
  it("lines up names and keeps each result on one short line", () => {
    expect(
      renderTable([
        { name: "Short", ok: true, detail: "" },
        { name: "Much longer", ok: false, detail: "two\r\nlines\u001b[31m" },
      ]),
    ).toBe("Short        pass\nMuch longer  FAIL  two lines [31m");
    expect(oneLine("x".repeat(500))).toHaveLength(200);
  });
});

const drift: Validation = { found: DRIFT_FLAGS, ms: 312.4 };
const nothing: Validation = { found: undefined, ms: 1 };
const none: Validation = { found: [], ms: 40 };
const oneFlag: Validation = { found: DRIFT_FLAGS.slice(1), ms: 1 };

/** Each way an answer can differ from the two expected flags, as it is told. */
const wrongAnswers: readonly (readonly [Validation, string])[] = [
  [nothing, "nothing checked."],
  [none, "no flags."],
  [oneFlag, 'hint "e-mail".'],
  [
    { found: [...DRIFT_FLAGS, ...DRIFT_FLAGS.slice(1)], ms: 1 },
    'strong "Invite Your Team", hint "e-mail", hint "e-mail".',
  ],
  [
    { found: DRIFT_FLAGS.map((flag) => ({ ...flag, level: "hint" })), ms: 1 },
    'hint "Invite Your Team", hint "e-mail".',
  ],
  [
    { found: DRIFT_FLAGS.map((flag) => ({ ...flag, words: "Team" })), ms: 1 },
    'strong "Team", hint "Team".',
  ],
];

describe("the flags Validate returns", () => {
  const flag = {
    level: "hint",
    start: { line: 1, character: 2 },
    end: { line: 1, character: 5 },
  };

  it("are read from a list of whole flags only", () => {
    expect(parseFlags([flag])).toEqual([flag]);
    expect(parseFlags([])).toEqual([]);
    const values = {
      nothing: undefined,
      "an object": {},
      "no level": [{ ...flag, level: undefined }],
      "no start": [{ ...flag, start: undefined }],
      "half an end": [{ ...flag, end: { line: 1 } }],
    };
    expect(
      passing<unknown>(values, (value) => parseFlags(value) !== undefined),
    ).toEqual([]);
  });

  it("are expected under the drifting words of the typed text", () => {
    for (const { words } of DRIFT_FLAGS) expect(DRIFT_TEXT).toContain(words);
    expect(DRIFT_FLAGS.map(({ level }) => level)).toEqual(["strong", "hint"]);
  });
});

describe("finding the drift", () => {
  const facts = {
    pageWasActive: true,
    first: drift,
    second: { ...drift, ms: 98.6 },
    savedText: "",
  };

  it("passes with the count and both times", () => {
    expect(judgeDrift(facts)).toEqual({
      ok: true,
      detail: "2 flags (1 strong, 1 hint), first Validate 312 ms, second 99 ms",
    });
  });

  it("says what was wrong with either run, the page or the file", () => {
    expectFaults(judgeDrift, facts, [
      ...wrongAnswers.map(
        ([first, told]) => [{ first }, `First: ${told}`] as const,
      ),
      ...wrongAnswers.map(
        ([second, told]) => [{ second }, `Second: ${told}`] as const,
      ),
      [{ savedText: DRIFT_TEXT }, "The file on disk holds the typed text."],
      [{ pageWasActive: false }, "The typed page was not the active one."],
    ]);
  });
});

describe("checking the page that was given", () => {
  const facts = { anotherWasActive: true, validation: drift };

  it("wants the drift found in the page that was not active", () => {
    expect(judgeGivenPage(facts)).toEqual({
      ok: true,
      detail: "2 flags, 312 ms",
    });
    expectFaults(judgeGivenPage, facts, [
      [{ anotherWasActive: false }, "The other page was not the active one."],
      ...wrongAnswers.map(
        ([validation, told]) => [{ validation }, `Found: ${told}`] as const,
      ),
    ]);
  });
});

describe("leaving other pages alone", () => {
  it("wants a check of the active page that found nothing", () => {
    const facts = { pageWasActive: true, validation: none };
    expect(judgeClean(facts)).toEqual({ ok: true, detail: "no flags, 40 ms" });
    expectFaults(judgeClean, facts, [
      [{ validation: oneFlag }, 'Found: hint "e-mail".'],
      [{ validation: nothing }, "Found: nothing checked."],
      [{ pageWasActive: false }, "The page to check was not the active one."],
    ]);
  });
});

describe("Validate before trust", () => {
  const quiet = {
    pageWasActive: true,
    result: undefined,
    hasIndexFolder: false,
    log: `${entry("Tulis 0.0.0 started")}\n${entry(PAUSED_LINE)}`,
  };

  it("wants nothing back and the worker never asked", () => {
    expect(judgeValidateBeforeTrust(quiet)).toEqual({ ok: true, detail: "" });
    const ran = "The log shows the worker ran.";
    expectFaults(judgeValidateBeforeTrust, quiet, [
      [{ pageWasActive: false }, "The page to check was not the active one."],
      [{ result: [] }, "Validate returned a result."],
      [{ hasIndexFolder: true }, "The repo has a .git/tulis folder."],
      [{ log: undefined }, "Tulis's log was not found, or can't be read."],
      [{ log: "x: learned from 6 docs" }, ran],
      [{ log: "x: couldn't check a page." }, ran],
      [{ log: "The background worker stopped." }, ran],
    ]);
  });
});

/** A hover as Tulis writes one, with its marks as numbered entities. */
function hoverFor(lines: readonly string[]): string {
  return lines.join("  \n").replaceAll('"', "&#34;").replaceAll("-", "&#45;");
}

const LINK = "[Show evidence](command:tulis.showEvidence?%5B%22a-b%22%2C0%5D)";

const goodHovers = FIX_FLAGS.map(({ hover }) => [
  "Another extension's hover",
  `${hoverFor(hover)}  \n${LINK}`,
]);

describe("the hovers over the flags", () => {
  it("are told apart and read as a writer sees them", () => {
    expect(tulisHover("**bold** words")).toBeUndefined();
    expect(tulisHover("**Coffee** \u00b7 Strong and dark")).toBeUndefined();
    expect(tulisHover(goodHovers[1]?.[1] ?? "")).toContain(
      'You wrote: "e-mail"',
    );
    expect(judgeHovers(goodHovers)).toEqual({ ok: true, detail: "" });
  });

  const [first = [], second = [], third = []] = goodHovers;
  const noFix = `${hoverFor([...(FIX_FLAGS[1]?.hover ?? []), "No automatic fix"])}  \n${LINK}`;

  it("fails on a hover that is missing, doubled, wrong or without link", () => {
    const hovers = {
      "one is missing": [first, second, []],
      "two are Tulis's": [[...first, ...first], second, third],
      "one says another thing": [first, third, third],
      "a fixable flag says it has no fix": [first, [noFix], third],
      "one has no link to its evidence": [
        first,
        [hoverFor(FIX_FLAGS[1]?.hover ?? [])],
        third,
      ],
    };
    expect(
      passing<string[][]>(hovers, (given) => judgeHovers(given).ok),
    ).toEqual([]);
  });
});

describe("the quick fixes offered", () => {
  const fixes = FIX_FLAGS.flatMap(({ fix }) =>
    fix === undefined ? [] : [fix],
  );
  const good = {
    onFlags: FIX_FLAGS.map(({ fix }) =>
      fix === undefined ? ["Other"] : [fix, "Other"],
    ),
    onPage: ["Other", ...fixes],
  };

  it("passes on exactly the expected ones, whatever others are there", () => {
    expect(judgeActions(good)).toEqual({ ok: true, detail: "" });
  });

  it("fails on a fix that is missing, or one too many", () => {
    const changes = {
      "none are offered": { onPage: [], onFlags: [[], [], []] },
      "the flag with no fix gets one": {
        onFlags: [fixes, ...good.onFlags.slice(1)],
      },
      "the page has one more": { onPage: [...fixes, "Tulis: more"] },
    };
    expect(
      passing<object>(
        changes,
        (change) => judgeActions({ ...good, ...change }).ok,
      ),
    ).toEqual([]);
  });
});

describe("moving between flags", () => {
  const places = MOVES.map(
    ([, flag]) => FIX_FLAGS[flag]?.start ?? { line: -1, character: -1 },
  );

  it("passes only on the expected places, in order", () => {
    expect(judgeMoves(places)).toEqual({ ok: true, detail: "" });
    expect(judgeMoves(places.slice(1)).ok).toBe(false);
    expect(judgeMoves([...places].reverse()).ok).toBe(false);
    expect(judgeMoves([]).ok).toBe(false);
  });
});

describe("a fix and its undo", () => {
  const good = {
    fixed: FIX_TEXT.replace(APPLIED.before, APPLIED.after),
    undone: FIX_TEXT,
    eol: "\n",
    flaggedAfterFix: false,
    flaggedAfterUndo: true,
    rechecked: 2,
  };

  const crlf = (text: string): string => inLineEndings(text, "\r\n");
  const onCrlf = {
    ...good,
    fixed: crlf(good.fixed),
    undone: crlf(good.undone),
    eol: "\r\n",
  };

  it("passes when all of it happened, with LF or CRLF", () => {
    expect(judgeFix(good)).toEqual({ ok: true, detail: "" });
    expect(judgeFix(onCrlf)).toEqual({ ok: true, detail: "" });
  });

  it("says which step went wrong", () => {
    const notFixed = "The fix did not change the text as expected.";
    const notUndone = "One undo did not give the old text back.";
    const mixedUp = (text: string) => text.replace("\r\n", "\n");
    expectFaults(judgeFix, good, [
      [{ fixed: FIX_TEXT }, notFixed],
      [{ rechecked: 3 }, "The new check gave 3 flags."],
      [{ rechecked: undefined }, "The new check gave undefined flags."],
      [{ flaggedAfterFix: true }, "The fixed word is still flagged."],
      [{ undone: good.fixed }, notUndone],
      [{ flaggedAfterUndo: false }, "The flag did not come back."],
    ]);
    expectFaults(judgeFix, onCrlf, [
      [{ fixed: mixedUp(onCrlf.fixed) }, notFixed],
      [{ fixed: good.fixed }, notFixed],
      [{ undone: mixedUp(onCrlf.undone) }, notUndone],
    ]);
  });
});

describe("quiet before trust", () => {
  const quiet = {
    pageWasActive: true,
    hovers: ["Another extension's hover"],
    titles: ["Other"],
    cursorMoved: false,
    evidence: undefined,
  };

  it("wants only others to answer, and the cursor to stay", () => {
    expect(judgeQuiet(quiet)).toEqual({ ok: true, detail: "" });
    expectFaults(judgeQuiet, quiet, [
      [{ pageWasActive: false }, "The page to check was not the active one."],
      [{ hovers: goodHovers[0] ?? [] }, "Tulis showed a hover."],
      [{ titles: ["Tulis: change"] }, "Tulis offered a fix."],
      [{ cursorMoved: true }, "The cursor moved."],
      [{ evidence: {} }, "Tulis showed evidence."],
    ]);
  });
});

describe("the evidence of a flag", () => {
  const lineOf = (folder: string, name: string, line: number) =>
    folder === "docs" && name === "page-3.md" && line === 5
      ? "Check your email first."
      : undefined;
  const example = {
    place: "page-3.md:5",
    folder: "docs",
    text: "Check your email first.",
  };
  const answer = (parts: object = {}) => ({
    apply: "Apply",
    counts: { rows: [{ label: '"email"', text: "8 docs" }] },
    examples: { lines: [example] },
    ...parts,
  });

  it("passes on counts, a real example and the button", () => {
    expect(judgeEvidence(answer(), lineOf)).toEqual({
      ok: true,
      detail: "1 examples",
    });
  });

  const lines = (change: object) => ({
    examples: { lines: [example, { ...example, ...change }] },
  });

  it("fails on an answer that lacks a part or cites another text", () => {
    const answers = {
      "no answer": undefined,
      "no counts": answer({ counts: { rows: [] } }),
      "another flag's counts": answer({
        counts: { rows: [{ label: "Period", text: "8 docs" }] },
      }),
      "no examples": answer({ examples: { lines: [] } }),
      "no button": answer({ apply: undefined }),
      "a line that is not there": answer(lines({ place: "page-3.md:4" })),
      "a page that is not there": answer(lines({ place: "page-99.md:5" })),
      "a text not on its line": answer(lines({ text: "Other words." })),
      "an empty text": answer(lines({ text: "" })),
    };
    expect(
      passing<unknown>(answers, (given) => judgeEvidence(given, lineOf).ok),
    ).toEqual([]);
  });
});

describe("the saved dismissal and answer", () => {
  const facts = {
    check: "term.email",
    words: ["press", "tap"],
    dismissed: { kind: "saved" },
    answered: { kind: "saved" },
    decisions: "- check: term.email\n",
    variants: "variants: [press, tap]\n",
  };

  it("pass when both files hold them, and say what is missing", () => {
    expect(judgeSaved(facts)).toEqual({ ok: true, detail: "" });
    expectFaults(judgeSaved, facts, [
      [{ check: undefined }, "No flag could be dismissed."],
      [
        { dismissed: { kind: "refused" } },
        'The dismissal gave {"kind":"refused"}.',
      ],
      [{ decisions: "" }, "The dismissal is not in .tulis/decisions."],
      [{ words: [] }, "No word pair was found."],
      [{ answered: undefined }, "The answer gave undefined."],
      [
        { variants: "variants: [press]" },
        "The answer is not in .tulis/variants.yaml.",
      ],
    ]);
  });
});

describe("the reviewed set of fixes", () => {
  const ticked = REVIEW_TEXT.replace("e-mail", "email").replace(
    "Click the button",
    "Click the button.",
  );

  it("passes a page with the ticked fixes only, with LF or CRLF", () => {
    expect(judgeReview(true, ticked, "\n")).toEqual({ ok: true, detail: "" });
    const text = inLineEndings(ticked, "\r\n");
    expect(judgeReview(true, text, "\r\n")).toEqual({ ok: true, detail: "" });
  });

  it("says which fixes the page holds, without the page's words", () => {
    const seen = (text: string) => judgeReview(true, text, "\n").detail;
    const wanted = "The page should hold fixes 1, 3: ";
    expect(seen(REVIEW_TEXT)).toBe(`${wanted}it holds none.`);
    expect(seen(ticked.replace("Open the menu", "Open the menu."))).toBe(
      `${wanted}it holds 1, 2, 3.`,
    );
    expect(seen(`${ticked}x`)).toBe(`${wanted}something else changed.`);
  });

  it("fails on mixed or other line endings, or with no preview", () => {
    const mixedUp = inLineEndings(ticked, "\r\n").replace("\r\n", "\n");
    expect(judgeReview(true, mixedUp, "\r\n").ok).toBe(false);
    expect(judgeReview(true, ticked, "\r\n").ok).toBe(false);
    expect(judgeReview(false, ticked, "\n").ok).toBe(false);
  });

  it("wants the old text back after an undo or a discard", () => {
    expect(judgeUndo({ restored: true, flagged: 3 }).ok).toBe(true);
    expect(judgeUndo({ restored: false, flagged: 3 }).ok).toBe(false);
    expect(judgeUndo({ restored: true, flagged: 2 }).detail).toBe(
      "2 of 3 flags came back.",
    );
    expect(judgeDiscard({ opened: true, unchanged: true }).ok).toBe(true);
    expect(judgeDiscard({ opened: true, unchanged: false }).ok).toBe(false);
    expect(judgeDiscard({ opened: false, unchanged: true }).ok).toBe(false);
  });
});

describe("the counts of fixes", () => {
  const stats = JSON.stringify({
    fixPreviews: 2,
    fixesSaved: 3,
    checks: { "a.one": { fixed: 4 }, "a.two": { fixed: 1 } },
    teamGroups: { fixed: 2 },
  });

  it("are read from the stats file, or zero for a damaged one", () => {
    expect(fixCounts(stats)).toEqual({ saved: 3, previews: 2, fixed: 7 });
    for (const text of ["{", "null"]) {
      expect(fixCounts(text)).toEqual({ saved: 0, previews: 0, fixed: 0 });
    }
  });

  it("pass with one set of two fixes and one preview more", () => {
    const before = { saved: 1, previews: 0, fixed: 1 };
    const after = { saved: 2, previews: 1, fixed: 3 };
    expect(judgeCounted(before, after)).toEqual({ ok: true, detail: "" });
    const judge = (counts: typeof after) => judgeCounted(before, counts);
    expectFaults(judge, after, [
      [{ saved: 3 }, "Added: 2 saved, 1 previewed, 2 fixes."],
      [{ previews: 0 }, "Added: 1 saved, 0 previewed, 2 fixes."],
      [{ fixed: 4 }, "Added: 1 saved, 1 previewed, 3 fixes."],
    ]);
  });
});

describe("judgeReport", () => {
  it("wants a report shown in a tab under its title", () => {
    const facts = { answer: true, tabs: ["Other", REPORT_TITLE] };
    expect(judgeReport(facts)).toEqual({ ok: true, detail: "" });
    const noReport = "The page did not show a report.";
    expectFaults(judgeReport, facts, [
      [{ answer: false }, noReport],
      [{ answer: undefined }, noReport],
      [{ tabs: ["Other"] }, `No tab is titled "${REPORT_TITLE}": ["Other"].`],
    ]);
  });
});

describe("judgeProblems", () => {
  const place = (line: number) => ({ line, character: 0 });
  const range = (line: number) => ({
    start: place(line),
    end: place(line + 1),
  });
  const listed = (line: number, severity = 2) => ({ ...range(line), severity });
  const facts = {
    flags: [
      { level: "strong", ...range(1) },
      { level: "hint", ...range(3) },
    ],
    listed: [listed(3), listed(1)],
    after: [],
  };

  it("wants the flags' places, all of one level, and none after", () => {
    expect(judgeProblems(facts)).toEqual({ ok: true, detail: "2 listed" });
    const none = "The page has no flags to list.";
    expectFaults(judgeProblems, facts, [
      [{ flags: [], listed: [] }, none],
      [{ flags: undefined }, none],
      [{ listed: [] }, "Listed at nowhere, not 1:0-2:0, 3:0-4:0."],
      [{ listed: [listed(5)] }, "Listed at 5:0-6:0, not 1:0-2:0, 3:0-4:0."],
      [{ listed: [listed(1), listed(3, 3)] }, "Not all are Information."],
      [{ after: [listed(1)] }, "1 still listed with the setting off."],
    ]);
  });
});

describe("judgeWholePage", () => {
  it("wants some flags, and more on the whole page", () => {
    expect(judgeWholePage({ changedOnly: 1, whole: 2 }).ok).toBe(true);
    const counts = {
      "no more on the whole page": [1, 1],
      "fewer on the whole page": [2, 1],
      "none on the changed line": [0, 2],
      "no first answer": [undefined, 2],
      "no second answer": [1, undefined],
    };
    expect(
      passing<(number | undefined)[]>(
        counts,
        ([changedOnly, whole]) => judgeWholePage({ changedOnly, whole }).ok,
      ),
    ).toEqual([]);
  });
});

describe("judgeCache", () => {
  const facts = {
    cleared: true,
    rebuilt: true,
    left: ["stats.json"],
    back: ["cache", "stats.json"],
  };

  it("wants stats only after clearing, then a cache again", () => {
    expect(judgeCache(facts)).toEqual({ ok: true, detail: "" });
    expectFaults(judgeCache, facts, [
      [{ cleared: false }, "Clear Cache did not answer true."],
      [{ rebuilt: undefined }, "Rebuild Index did not answer true."],
      [{ left: ["cache", "stats.json"] }, "After clearing: cache, stats.json."],
      [{ left: [] }, "After clearing: nothing."],
      [{ back: ["stats.json"] }, "No cache after rebuilding."],
    ]);
  });
});

describe("judgeTerm", () => {
  const facts = {
    before: ["e-mail"],
    chosen: ["email"],
    after: ["e-mail"],
    saved: { kind: "saved" },
    takenBack: { kind: "saved" },
    oldFile: "version: 1\n",
    newFile: "version: 1\n",
  };

  it("wants a flag that turns round and back", () => {
    expect(judgeTerm(facts)).toEqual({ ok: true, detail: "" });
    expectFaults(judgeTerm, facts, [
      [{ before: [] }, "Before: nothing."],
      [{ saved: { kind: "refused" } }, 'Choosing gave {"kind":"refused"}.'],
      [{ chosen: ["e-mail"] }, "Chosen: e-mail."],
      [{ takenBack: undefined }, "Taking back gave undefined."],
      [{ after: ["email"] }, "After: email."],
      [
        { newFile: "version: 1\ngroups:\n" },
        ".tulis/variants.yaml is not as it was.",
      ],
    ]);
  });
});

describe("judgeFolders", () => {
  it("wants the two problems", () => {
    const notRepo = { kind: "failed", problem: "not-a-repo" };
    const noMain = { kind: "failed", problem: "no-prod-branch" };
    expect(judgeFolders({ notRepo, noMain }).ok).toBe(true);
    expectFaults(judgeFolders, { notRepo, noMain }, [
      [{ notRepo: noMain }, "no-prod-branch, no-prod-branch"],
      [{ noMain: notRepo }, "not-a-repo, not-a-repo"],
      [{ notRepo: undefined }, "undefined, no-prod-branch"],
      [{ noMain: { kind: "indexed" } }, 'not-a-repo, {"kind":"indexed"}'],
    ]);
  });
});

const failedNames = (rows: readonly { name: string; ok: boolean }[]) =>
  rows.filter((row) => !row.ok).map((row) => row.name);

describe("the rows of the clicked window", () => {
  const reported = CLICK_CHECKS.map((name) => ({ name, ok: true, detail: "" }));

  it("has these rows, in this order", () => {
    expect(clickRows(reported).map((row) => row.name)).toEqual([
      "Clicking Validate draws a highlight",
      "The panel lists the flag",
      "Clicking the flag goes to its line",
      "Clicking Apply puts the fix in",
      "The undo key takes the fix back",
      "The lightbulb offers the fix",
      "Choosing it puts the fix in",
    ]);
    expect(exitCodeFor(clickRows(reported))).toBe(0);
  });

  it("fails each row not reported, and keeps a failure as reported", () => {
    expect(failedNames(clickRows([]))).toEqual([...CLICK_CHECKS]);
    expect(failedNames(clickRows(reported.slice(1)))).toEqual([
      CLICK_CHECKS[0],
    ]);
    const failed = { name: CLICK_CHECKS[2], ok: false, detail: "why" };
    const rows = clickRows([
      ...reported.slice(0, 2),
      failed,
      ...reported.slice(3),
    ]);
    expect(rows[2]).toEqual(failed);
  });
});

describe("judgeOffered", () => {
  it("passes a menu with the fix, and says what else it found", () => {
    const row = 'Tulis: change to "email"';
    expect(judgeOffered(["Quick Fix", row])).toEqual({ ok: true, detail: "" });
    expect(judgeOffered(undefined).detail).toBe(
      "The lightbulb's menu did not open.",
    );
    expect(judgeOffered(["Quick Fix", "Tulis: change to x"])).toEqual({
      ok: false,
      detail: `No row starts with ${row}: ["Quick Fix","Tulis: change to x"].`,
    });
  });
});

describe("the clicked window's state", () => {
  const state = { vscode: "1.0.0", line: 4, text: "a", eol: "\r\n" };

  it("is read only when whole and sound", () => {
    expect(parseClickState(JSON.stringify(state))).toEqual(state);
    const texts = {
      "cut short": JSON.stringify(state).slice(0, -2),
      "not an object": "null",
      "no line": JSON.stringify({ ...state, line: undefined }),
      "a number as text": JSON.stringify({ ...state, text: 1 }),
      "no line ending": JSON.stringify({ ...state, eol: undefined }),
      "another line ending": JSON.stringify({ ...state, eol: "\r" }),
      "no version": JSON.stringify({ ...state, vscode: undefined }),
    };
    expect(
      passing<string>(texts, (text) => parseClickState(text) !== undefined),
    ).toEqual([]);
  });
});

const word = { x: 100, y: 52, width: 40, height: 15 };
const mark: Mark = {
  x: 101,
  y: 50,
  width: 39,
  height: 19,
  background: "rgba(159, 176, 214, 0.2)",
};
const drawn = { marks: [mark], word };

describe("judgeHighlight", () => {
  const facts = { before: [], after: drawn };
  const after = (marks: readonly Mark[]) => ({
    after: { ...drawn, marks },
  });

  it("passes a highlight drawn over the word", () => {
    expect(judgeHighlight(facts)).toEqual({ ok: true, detail: "" });
    const solid = { ...mark, background: "rgb(1, 2, 3)" };
    expect(judgeHighlight({ ...facts, ...after([solid]) }).ok).toBe(true);
  });

  it("says what is wrong with what was drawn", () => {
    const clear = { ...mark, background: "rgba(0, 0, 0, 0)" };
    const noColour = { ...mark, background: "none" };
    const unseen: unknown = expect.stringContaining(
      "no background that can be seen",
    );
    const astray: unknown = expect.stringContaining("not over");
    const noSize = "The highlight has no size.";
    expectFaults(judgeHighlight, facts, [
      [
        { before: [mark] },
        "A highlight was drawn before Validate was clicked.",
      ],
      [after([]), "No highlight is drawn."],
      [
        { after: { ...drawn, word: undefined } },
        'The word "e-mail" is not on the page.',
      ],
      [after([{ ...mark, width: 0 }]), noSize],
      [after([{ ...mark, height: 0 }]), noSize],
      [after([clear]), unseen],
      [after([noColour]), unseen],
      [after([{ ...mark, x: 60 }]), astray],
      [after([{ ...mark, width: 80 }]), astray],
      [after([{ ...mark, y: 68 }]), astray],
      [after([mark, { ...mark, y: 68 }]), astray],
    ]);
  });
});

describe("judgeListed", () => {
  it("passes the one flag for the word only", () => {
    expect(judgeListed(["Wording: e-mail"]).ok).toBe(true);
    const lists = [undefined, [], ["e-mail", "e-mail"], ["Headings"]];
    expect(lists.map((flags) => judgeListed(flags))).toEqual(
      [
        "The Tulis panel is not showing.",
        "The panel lists no flag.",
        "The panel lists 2 flags, not one.",
        'The panel lists "Headings", with no "e-mail".',
      ].map((detail) => ({ ok: false, detail })),
    );
  });
});

describe("judgeWent", () => {
  it("passes a move to the flag's line", () => {
    expect(judgeWent({ from: 0, to: 4 }).ok).toBe(true);
    expect(judgeWent({ from: 4, to: 4 }).detail).toContain("before the click");
    expect(judgeWent({ from: 0, to: 0 }).detail).toContain(
      "on line 1, not line 5",
    );
  });
});

// The click page on each system, and one whose line endings were mixed up.
const CRLF = "\r\n";
const mixed = (text: string): string =>
  inLineEndings(text, CRLF).replace(CRLF, "\n");

describe("judgeApplied", () => {
  it("wants the fixed page, with nothing drawn", () => {
    const facts = { text: CLICK_FIXED_TEXT, eol: "\n", marks: [] };
    const crlf = inLineEndings(CLICK_FIXED_TEXT, CRLF);
    expect(judgeApplied(facts).ok).toBe(true);
    expect(judgeApplied({ ...facts, text: crlf, eol: CRLF }).ok).toBe(true);
    const reads: unknown = expect.stringContaining("The page reads");
    expectFaults(judgeApplied, facts, [
      [{ text: CLICK_TEXT }, reads],
      [{ marks: [mark] }, "A highlight is still drawn."],
      [{ text: mixed(CLICK_FIXED_TEXT), eol: CRLF }, reads],
      [{ eol: CRLF }, reads],
    ]);
  });
});

describe("judgeUndone", () => {
  const facts = { applied: true, text: CLICK_TEXT, eol: "\n", drawn };

  it("wants the old page and its highlight back", () => {
    const crlf = inLineEndings(CLICK_TEXT, CRLF);
    expect(judgeUndone(facts).ok).toBe(true);
    expect(judgeUndone({ ...facts, text: crlf, eol: CRLF }).ok).toBe(true);
    const reads: unknown = expect.stringContaining("The page reads");
    expectFaults(judgeUndone, facts, [
      [{ applied: false }, "There was no fix to take back."],
      [{ text: CLICK_FIXED_TEXT }, reads],
      [{ text: mixed(CLICK_TEXT), eol: CRLF }, reads],
      [{ eol: CRLF }, reads],
      [{ drawn: { marks: [], word } }, "No highlight is drawn."],
    ]);
  });
});
