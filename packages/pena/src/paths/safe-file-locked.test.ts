import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTempFolders } from "../test-support/temp-folders.js";
import { openCache } from "../cache/open-cache.js";
import { createCacheKey } from "../cache/cache-key.js";
import { readCacheJson, writeCacheText } from "../cache/cache-file.js";
import { listTeamFiles, writeTeamFile } from "../config/team-file.js";
import {
  createFolders,
  listFolder,
  planWrite,
  readRegularFileCapped,
  removeFile,
  removeFolderTree,
  writeFileAtomic,
} from "./safe-file.js";
import { resolveForRead, SafePathError } from "./safe-path.js";

type Call =
  | "unlink"
  | "rmdir"
  | "rename"
  | "open"
  | "lstat"
  | "realpath"
  | "readdir"
  | "mkdir";

interface Lock {
  readonly call: Call;
  readonly code: string;
  /** Refusals still to give. */
  left: number;
  /** Runs at a refusal: what another process does during the wait. */
  readonly meanwhile?: () => void;
  /** Only this path is refused; every path when undefined. */
  readonly at?: (path: string) => boolean;
  /** Runs after each call that was let through. */
  readonly after?: () => void;
}

const hooks = vi.hoisted(() => ({
  lock: undefined as Lock | undefined,
  tries: 0,
  thrown: undefined as Error | undefined,
}));

// Lets a test act as another program holding a file open.
vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();
  /** Makes the call unless the lock refuses it. */
  const through = async <T>(
    call: Call,
    path: unknown,
    action: () => Promise<T>,
  ): Promise<T> => {
    const lock = hooks.lock;
    if (lock?.call !== call || lock.at?.(String(path)) === false) {
      return action();
    }
    hooks.tries += 1;
    if (lock.left > 0) {
      lock.left -= 1;
      lock.meanwhile?.();
      hooks.thrown = Object.assign(new Error("locked"), { code: lock.code });
      throw hooks.thrown;
    }
    const result = await action();
    lock.after?.();
    return result;
  };
  return {
    ...original,
    unlink: (path: string) =>
      through("unlink", path, () => original.unlink(path)),
    rmdir: (path: string) => through("rmdir", path, () => original.rmdir(path)),
    rename: (from: string, to: string) =>
      through("rename", from, () => original.rename(from, to)),
    open: (...args: Parameters<typeof original.open>) =>
      through("open", args[0], () => original.open(...args)),
    lstat: (path: string) => through("lstat", path, () => original.lstat(path)),
    realpath: (path: string) =>
      through("realpath", path, () => original.realpath(path)),
    readdir: (path: string, options?: { withFileTypes: true }) =>
      through<unknown>("readdir", path, () =>
        options === undefined
          ? original.readdir(path)
          : original.readdir(path, options),
      ),
    mkdir: (path: string) => through("mkdir", path, () => original.mkdir(path)),
  };
});

const temp = createTempFolders("tulis-locked-");

afterEach(() => {
  hooks.lock = undefined;
  hooks.tries = 0;
  hooks.thrown = undefined;
  temp.removeAll();
});

const FILE = ["a", "b", "f.json"];
const TREE = ["a", "b"];

function folder(): string {
  const root = temp.make();
  mkdirSync(join(root, "a", "b"), { recursive: true });
  writeFileSync(join(root, ...FILE), "x");
  return root;
}

function lock(
  call: Call,
  code: string,
  left: number,
  meanwhile?: () => void,
): void {
  hooks.lock = { call, code, left, ...(meanwhile && { meanwhile }) };
}

describe.each(["EPERM", "EBUSY"])("deleting while locked (%s)", (code) => {
  it.each([1, 3])("removes a file refused %i times", async (times) => {
    const root = folder();
    lock("unlink", code, times);
    expect(await removeFile(root, FILE)).toBe(true);
    expect(hooks.tries).toBe(times + 1);
    expect(existsSync(join(root, ...FILE))).toBe(false);
  });

  it.each([1, 3])("removes a folder refused %i times", async (times) => {
    const root = folder();
    lock("rmdir", code, times);
    await removeFolderTree(root, TREE);
    expect(hooks.tries).toBe(times + 1);
    expect(existsSync(join(root, ...TREE))).toBe(false);
  });

  it("gives up on a file after 4 tries", async () => {
    const root = folder();
    lock("unlink", code, Infinity);
    await expect(removeFile(root, FILE)).rejects.toMatchObject({ code });
    expect(hooks.tries).toBe(4);
    expect(existsSync(join(root, ...FILE))).toBe(true);
  });

  it("gives up on a folder after 4 tries", async () => {
    const root = folder();
    lock("unlink", code, Infinity);
    await expect(removeFolderTree(root, TREE)).rejects.toMatchObject({ code });
    expect(hooks.tries).toBe(4);
    expect(existsSync(join(root, ...FILE))).toBe(true);
  });
});

describe("deleting after a refusal", () => {
  it("throws another error at once", async () => {
    const root = folder();
    lock("unlink", "EACCES", Infinity);
    await expect(removeFile(root, FILE)).rejects.toMatchObject({
      code: "EACCES",
    });
    expect(hooks.tries).toBe(1);
  });

  it("returns false when the file goes during the wait", async () => {
    const root = folder();
    lock("unlink", "EPERM", 1, () => {
      rmSync(join(root, ...FILE));
    });
    expect(await removeFile(root, FILE)).toBe(false);
  });
});

describe("a link that appears during the wait", () => {
  /** Holds the names that a delete through a link would reach. */
  function makeOutside(): string {
    const outside = temp.make();
    mkdirSync(join(outside, "b"));
    writeFileSync(join(outside, "f.json"), "KEEP");
    writeFileSync(join(outside, "b", "f.json"), "KEEP");
    return outside;
  }

  function replaceWithLink(path: string, outside: string): void {
    renameSync(path, join(dirname(path), "moved"));
    symlinkSync(outside, path, "junction");
  }

  function expectUntouched(outside: string): void {
    expect(readdirSync(outside).sort()).toEqual(["b", "f.json"]);
    expect(readFileSync(join(outside, "f.json"), "utf8")).toBe("KEEP");
    expect(readFileSync(join(outside, "b", "f.json"), "utf8")).toBe("KEEP");
  }

  it.each([
    { at: ["a"], problem: "not-a-real-folder" },
    { at: ["a", "b"], problem: "not-a-real-folder" },
    { at: FILE, problem: "not-a-file" },
  ])("is refused by removeFile at $at", async ({ at, problem }) => {
    const root = folder();
    const outside = makeOutside();
    lock("unlink", "EPERM", 1, () => {
      replaceWithLink(join(root, ...at), outside);
    });
    const failure = removeFile(root, FILE);
    await expect(failure).rejects.toThrow(SafePathError);
    await expect(failure).rejects.toMatchObject({ problem });
    expect(hooks.tries).toBe(1);
    expectUntouched(outside);
  });

  it.each([{ at: ["a"] }, { at: TREE }])(
    "is refused by removeFolderTree at $at",
    async ({ at }) => {
      const root = folder();
      const outside = makeOutside();
      lock("unlink", "EPERM", 1, () => {
        replaceWithLink(join(root, ...at), outside);
      });
      const failure = removeFolderTree(root, TREE);
      await expect(failure).rejects.toThrow(SafePathError);
      await expect(failure).rejects.toMatchObject({
        problem: "not-a-real-folder",
      });
      expect(hooks.tries).toBe(1);
      expectUntouched(outside);
    },
  );
});

describe("deleting a tree one name at a time", () => {
  /** a/b/f.json and a/c/f.json, and a folder outside with the same names. */
  function trees(): { root: string; outside: string } {
    const root = folder();
    mkdirSync(join(root, "a", "c"));
    writeFileSync(join(root, "a", "c", "f.json"), "x");
    const outside = temp.make();
    mkdirSync(join(outside, "c"));
    writeFileSync(join(outside, "f.json"), "KEEP");
    writeFileSync(join(outside, "c", "f.json"), "KEEP");
    return { root, outside };
  }

  function expectKept(outside: string): void {
    expect(readdirSync(outside).sort()).toEqual(["c", "f.json"]);
    expect(readdirSync(join(outside, "c"))).toEqual(["f.json"]);
    expect(readFileSync(join(outside, "f.json"), "utf8")).toBe("KEEP");
  }

  function replaceWithLink(path: string, outside: string): void {
    renameSync(path, `${path}-moved`);
    symlinkSync(outside, path, "junction");
  }

  it("gives each of two held files its own waits", async () => {
    const root = folder();
    writeFileSync(join(root, "a", "b", "g.json"), "x");
    const refused = new Map<string, number>();
    hooks.lock = {
      call: "unlink",
      code: "EBUSY",
      left: Infinity,
      at: (path) => {
        const times = refused.get(path) ?? 0;
        refused.set(path, times + 1);
        return times < 3;
      },
    };
    await removeFolderTree(root, TREE);
    expect(hooks.tries).toBe(6);
    expect(existsSync(join(root, ...TREE))).toBe(false);
  });

  it("stops when a folder above becomes a link while a file waits", async () => {
    const { root, outside } = trees();
    mkdirSync(join(root, "a", "b", "c"));
    renameSync(join(root, ...FILE), join(root, "a", "b", "c", "f.json"));
    // The same names through the link, so only the look can stop the delete.
    mkdirSync(join(outside, "b", "c"), { recursive: true });
    writeFileSync(join(outside, "b", "c", "f.json"), "KEEP");
    lock("unlink", "EPERM", 1, () => {
      replaceWithLink(join(root, "a"), outside);
    });
    await expect(removeFolderTree(root, ["a"])).rejects.toMatchObject({
      problem: "not-a-real-folder",
    });
    expect(readFileSync(join(outside, "b", "c", "f.json"), "utf8")).toBe(
      "KEEP",
    );
  });

  it.each([
    ["at once", 0],
    ["on its second try", 1],
  ])(
    "stops when a link lands right after a file went %s",
    async (_when, refusals) => {
      const root = folder();
      writeFileSync(join(root, "a", "b", "g.json"), "x");
      const outside = temp.make();
      for (const name of ["f.json", "g.json"]) {
        writeFileSync(join(outside, name), "KEEP");
      }
      hooks.lock = {
        call: "unlink",
        code: "EPERM",
        left: refusals,
        after: () => {
          if (hooks.tries === refusals + 1) {
            replaceWithLink(join(root, ...TREE), outside);
          }
        },
      };
      await expect(removeFolderTree(root, TREE)).rejects.toMatchObject({
        problem: "not-a-real-folder",
      });
      expect(readdirSync(outside).sort()).toEqual(["f.json", "g.json"]);
    },
  );

  it("refuses a neighbouring folder that becomes a link during a wait", async () => {
    const { root, outside } = trees();
    let held = "";
    hooks.lock = {
      call: "unlink",
      code: "EPERM",
      left: 1,
      at: (path) => {
        held ||= path;
        return true;
      },
      // Whichever of the two folders is not being emptied.
      meanwhile: () => {
        const other = dirname(held).endsWith("b") ? "c" : "b";
        replaceWithLink(join(root, "a", other), outside);
      },
    };
    await expect(removeFolderTree(root, ["a"])).rejects.toMatchObject({
      problem: "not-a-real-folder",
    });
    expectKept(outside);
  });

  it("looks again at a folder that seems odd for a moment", async () => {
    const root = folder();
    const inner = join(root, ...TREE);
    hooks.lock = {
      call: "readdir",
      code: "EPERM",
      left: 0,
      // Listed as a folder, then looks like a file until the second look.
      after: () => {
        rmSync(inner, { recursive: true });
        writeFileSync(inner, "x");
        lockAt("lstat", inner, 0, {
          after: () => {
            if (!statSync(inner).isFile()) return;
            rmSync(inner);
            mkdirSync(inner);
          },
        });
      },
    };
    await removeFolderTree(root, ["a"]);
    expect(existsSync(join(root, "a"))).toBe(false);
  });
});

describe("saving while locked", () => {
  const save = (root: string): Promise<void> =>
    writeFileAtomic(root, "f.json", "new", 0o600, { durable: false });

  it("saves after one refused rename", async () => {
    const root = temp.make();
    lock("rename", "EPERM", 1);
    await save(root);
    expect(hooks.tries).toBe(2);
    expect(readdirSync(root)).toEqual(["f.json"]);
    expect(readFileSync(join(root, "f.json"), "utf8")).toBe("new");
  });

  it("gives up after 4 tries and leaves no temp file", async () => {
    const root = temp.make();
    lock("rename", "EPERM", Infinity);
    await expect(save(root)).rejects.toMatchObject({ code: "EPERM" });
    expect(hooks.tries).toBe(4);
    expect(readdirSync(root)).toEqual([]);
  });
});

/** Refuses one call on one path. */
function lockAt(
  call: Call,
  path: string,
  left: number,
  extra: Pick<Lock, "meanwhile" | "after"> = {},
): void {
  const at = (asked: string): boolean => asked === path;
  hooks.lock = { call, code: "EPERM", left, at, ...extra };
}

describe("looking while locked", () => {
  it("reads a file refused once", async () => {
    const file = join(folder(), ...FILE);
    lockAt("open", file, 1);
    expect((await readRegularFileCapped(file, 10)).toString()).toBe("x");
    expect(hooks.tries).toBe(2);
  });

  it.each(["lstat", "open"] as const)(
    "reads a name as missing when it goes after a refused %s",
    async (call) => {
      const root = folder();
      const file = join(root, ...FILE);
      lockAt(call, file, 1, {
        meanwhile: () => {
          rmSync(file);
        },
      });
      const cache = { location: { gitCommonDir: root } };
      expect(await readCacheJson(cache, FILE, 10)).toEqual({ kind: "missing" });
    },
  );

  it("lists a folder refused once", async () => {
    const root = folder();
    lockAt("readdir", join(root, ...TREE), 1);
    expect(await listFolder(root, TREE)).toEqual(["f.json"]);
    expect(hooks.tries).toBe(2);
  });

  it("makes a folder it couldn't make at first", async () => {
    const root = temp.make();
    const plan = await planWrite(root, ["new", "f.json"]);
    lockAt("mkdir", join(root, "new"), 1);
    expect(await createFolders(plan)).toBe(join(root, "new"));
    expect(existsSync(join(root, "new"))).toBe(true);
  });

  it("gives the original error back after the last wait", async () => {
    const file = join(folder(), ...FILE);
    lockAt("open", file, Infinity);
    const failure: unknown = await readRegularFileCapped(file, 10).catch(
      (error: unknown) => error,
    );
    expect(failure).toBe(hooks.thrown);
    expect(hooks.tries).toBe(4);
  });

  it("refuses a link with no wait", async () => {
    const root = folder();
    symlinkSync(join(root, "a"), join(root, "link"), "junction");
    lockAt("lstat", join(root, "link"), 0);
    await expect(listFolder(root, ["link"])).rejects.toMatchObject({
      problem: "not-a-real-folder",
    });
    expect(hooks.tries).toBe(1);
  });

  it("accepts an odd entry that turns out to be a folder", async () => {
    const root = temp.make();
    const odd = join(root, "odd");
    writeFileSync(odd, "x");
    lockAt("lstat", odd, 0, {
      after: () => {
        if (hooks.tries > 1) return;
        rmSync(odd);
        mkdirSync(odd);
      },
    });
    expect(await listFolder(root, ["odd"])).toEqual([]);
    expect(hooks.tries).toBe(2);
  });

  it("refuses an entry that stays odd", async () => {
    const root = temp.make();
    writeFileSync(join(root, "odd"), "x");
    lockAt("lstat", join(root, "odd"), 0);
    await expect(listFolder(root, ["odd"])).rejects.toMatchObject({
      problem: "not-a-real-folder",
    });
    expect(hooks.tries).toBe(4);
  });

  it("never deletes a cache whose key file stays locked", async () => {
    const root = temp.make();
    const key = createCacheKey([]);
    await openCache({ gitCommonDir: root }, key);
    const planted = join(root, "tulis", "cache", "planted.bin");
    writeFileSync(planted, "PLANTED");
    lockAt("open", join(root, "tulis", "cache", "key.json"), Infinity);
    await expect(openCache({ gitCommonDir: root }, key)).rejects.toMatchObject({
      problem: "unreadable",
    });
    expect(existsSync(planted)).toBe(true);
  });
});

describe("a link that appears while a look waits", () => {
  interface Case {
    readonly what: string;
    readonly call: Call;
    /** The refused path below the root; a temp file when undefined. */
    readonly at: readonly string[] | undefined;
    /** The folder below the root that becomes a link. */
    readonly swap: readonly string[];
    /** `arm` sets the lock, once any setting up is done. */
    readonly run: (root: string, arm: () => void) => Promise<unknown>;
    readonly refusal: object;
  }
  const notReal = { problem: "not-a-real-folder" };
  const linkRefused = { problem: "link-refused" };
  const TEAM = [".tulis", "sub"];

  const cases: readonly Case[] = [
    {
      what: "resolveForRead",
      call: "lstat",
      at: TREE,
      swap: ["a"],
      run: (root, arm) => {
        arm();
        return resolveForRead(root, FILE, { allowLinks: false });
      },
      refusal: linkRefused,
    },
    {
      what: "resolveForRead following links",
      call: "realpath",
      at: FILE,
      swap: ["a"],
      run: (root, arm) => {
        arm();
        return resolveForRead(root, FILE, { allowLinks: true });
      },
      refusal: { problem: "outside-root" },
    },
    {
      what: "readRegularFileCapped",
      call: "open",
      at: FILE,
      swap: ["a"],
      run: (root, arm) => {
        arm();
        return readRegularFileCapped(join(root, ...FILE), 10);
      },
      refusal: linkRefused,
    },
    {
      what: "planWrite",
      call: "lstat",
      at: TREE,
      swap: ["a"],
      run: (root, arm) => {
        arm();
        return planWrite(root, FILE);
      },
      refusal: notReal,
    },
    {
      what: "listFolder",
      call: "readdir",
      at: TREE,
      swap: ["a"],
      run: (root, arm) => {
        arm();
        return listFolder(root, TREE);
      },
      refusal: notReal,
    },
    {
      what: "createFolders making a folder",
      call: "mkdir",
      at: [...TREE, "c"],
      swap: ["a"],
      run: async (root, arm) => {
        const plan = await planWrite(root, [...TREE, "c", "f.json"]);
        arm();
        return createFolders(plan);
      },
      refusal: notReal,
    },
    {
      what: "createFolders looking at what it made",
      call: "lstat",
      at: [...TREE, "d"],
      swap: ["a"],
      run: async (root, arm) => {
        const plan = await planWrite(root, [...TREE, "d", "f.json"]);
        arm();
        return createFolders(plan);
      },
      refusal: notReal,
    },
    {
      what: "writeFileAtomic",
      call: "open",
      at: undefined,
      swap: ["a"],
      run: (root, arm) => {
        arm();
        return writeFileAtomic(join(root, ...TREE), "f.json", "new", 0o600, {
          durable: false,
        });
      },
      refusal: notReal,
    },
    {
      what: "listTeamFiles",
      call: "readdir",
      at: TEAM,
      swap: TEAM,
      run: (root, arm) => {
        arm();
        return listTeamFiles(root, ["sub"], {
          extension: ".json",
          maxFiles: 5,
        });
      },
      refusal: { reason: "The folder could not be read." },
    },
    {
      what: "writeTeamFile looking for a new file",
      call: "realpath",
      at: [...TEAM, "new.yaml"],
      swap: TEAM,
      run: (root, arm) => {
        arm();
        return writeTeamFile(root, ["sub", "new.yaml"], "new", {
          maxBytes: 10,
          expected: null,
        });
      },
      refusal: {
        reason:
          "A folder in the way is not a real folder, so nothing was written.",
      },
    },
  ];

  it.each(cases)(
    "is refused by $what",
    async ({ call, at, swap, run, refusal }) => {
      const root = folder();
      mkdirSync(join(root, ...TEAM), { recursive: true });
      // The same names as inside the root, so a look through the link works.
      const outside = temp.make();
      mkdirSync(join(outside, "b", "d"), { recursive: true });
      writeFileSync(join(outside, "b", "f.json"), "KEEP");
      const arm = (): void => {
        const path = at === undefined ? undefined : join(root, ...at);
        hooks.lock = {
          call,
          code: "EPERM",
          left: 1,
          at: (asked) =>
            path === undefined ? asked.endsWith(".tmp") : asked === path,
          meanwhile: () => {
            const target = join(root, ...swap);
            renameSync(target, join(dirname(target), "moved"));
            symlinkSync(outside, target, "junction");
          },
        };
      };

      await expect(run(root, arm)).rejects.toMatchObject(refusal);
      expect(readdirSync(outside)).toEqual(["b"]);
      expect(readdirSync(join(outside, "b")).sort()).toEqual(["d", "f.json"]);
      expect(readFileSync(join(outside, "b", "f.json"), "utf8")).toBe("KEEP");
    },
  );
});

describe("a folder gone right after it was made", () => {
  /** Saves a cache file while `meanwhile` acts on the new folder, once. */
  async function save(
    meanwhile: (folder: string) => void,
  ): Promise<{ root: string; saved: Promise<void> }> {
    const root = temp.make();
    const made = join(root, "new");
    lockAt("mkdir", made, 0, {
      after: () => {
        if (hooks.tries === 1) meanwhile(made);
      },
    });
    const cache = { location: { gitCommonDir: root } };
    const saved = writeCacheText(cache, ["new", "f.json"], "x", 10);
    await saved.catch(() => undefined);
    return { root, saved };
  }

  it("is made again, and the file is saved", async () => {
    const { root, saved } = await save((made) => {
      rmSync(made, { recursive: true });
    });
    await saved;
    expect(readFileSync(join(root, "new", "f.json"), "utf8")).toBe("x");
    expect(hooks.tries).toBe(2);
  });

  it("is refused when a link is there instead", async () => {
    const outside = temp.make();
    const { saved } = await save((made) => {
      rmSync(made, { recursive: true });
      symlinkSync(outside, made, "junction");
    });
    await expect(saved).rejects.toMatchObject({ problem: "not-a-real-folder" });
    expect(hooks.tries).toBe(1);
    expect(readdirSync(outside)).toEqual([]);
  });
});
