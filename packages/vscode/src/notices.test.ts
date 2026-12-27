// A save that fails over a team file, told with a way to open it.
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDismissals } from "./dismiss-flag.js";
import { tellFailure } from "./failure-notice.js";
import { offer } from "./notices.js";
import { makeFlag } from "./test-support/flags.js";
import type { PageFlag } from "./worker/messages.js";
import {
  executed,
  files,
  informationMessages,
  openPage,
  reset,
  shownDocuments,
  state,
  Uri,
} from "./test-support/vscode.js";

const settle = () => new Promise((done) => setImmediate(done));
const FILE = resolve("docs/.tulis/variants.yaml");

beforeEach(() => {
  reset();
  state.folders = [{ name: "docs", uri: Uri.file(resolve("docs")) }];
});

describe("offer", () => {
  it("runs nothing for a closed notice, and never rejects", async () => {
    let ran = 0;
    offer("a", "b", () => (ran += 1));
    state.answer = "b";
    offer("c", "b", () => Promise.reject(new Error("x")));
    state.failing = true;
    offer("d", "b", () => (ran += 1));
    await settle();
    expect(ran).toBe(0);
    expect(informationMessages).toHaveLength(3);
  });
});

describe("the notice for a folder git blocks", () => {
  const MESSAGE =
    "Not checked: git blocks this folder, because another user owns it.";

  function tellRefused(): void {
    const log = { show: vi.fn() };
    tellFailure(
      MESSAGE,
      { kind: "failed", problem: "repo-refused", errorName: undefined },
      { log, chooseBranch: vi.fn() },
    );
  }

  it("opens VS Code's list of blocked folders from its button", async () => {
    state.answer = "Mark as Safe...";
    tellRefused();
    await settle();
    expect(informationMessages).toEqual([
      { message: MESSAGE, buttons: ["Mark as Safe..."] },
    ]);
    expect(executed).toEqual([
      { id: "git.manageUnsafeRepositories", args: [] },
    ]);
  });

  it("runs nothing when the notice is closed", async () => {
    tellRefused();
    await settle();
    expect(informationMessages).toHaveLength(1);
    expect(executed).toEqual([]);
  });
});

describe("a dismissal stopped by a team file", () => {
  it("offers the file at its line", async () => {
    files.set(FILE, "a\nb\n");
    state.answer = "Open File";
    const said: string[] = [];
    const dismissals: {
      dismiss(page: unknown, flag: PageFlag): Promise<void>;
    } = createDismissals({
      save: () =>
        Promise.resolve({
          kind: "failed",
          problem: "team-file",
          errorName: undefined,
          file: ".tulis/variants.yaml",
          path: FILE,
          line: 2,
        }),
      hideKind: () => 0,
      tell: (message) => said.push(message),
    });
    const page = openPage("# A\n", resolve("docs/a.md"));
    await dismissals.dismiss(page, makeFlag({ dismiss: "term.sign-in" }));
    await settle();
    expect(informationMessages).toEqual([
      {
        message: "Not saved: .tulis/variants.yaml has a mistake on line 2.",
        buttons: ["Open File"],
      },
    ]);
    expect(said).toEqual([]);
    expect(shownDocuments[0]?.options?.selection?.start.line).toBe(1);
  });
});
