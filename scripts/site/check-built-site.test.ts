import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkBuiltSite, findProblems } from "./check-built-site.ts";

const folders: string[] = [];

function tempFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), "tulis-dist-"));
  folders.push(folder);
  return folder;
}

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

/** A small site with `body` in the page a/index.html. */
function site(body: string, css = ""): Map<string, string> {
  return new Map([
    ["index.html", '<h1 id="top">Home</h1>'],
    ["a/index.html", body],
    ["a/style.css", css],
    ["a/a b&c.png", ""],
  ]);
}

const OUT = "https://example.com/x";

describe("findProblems", () => {
  it.each([
    ["a missing file", '<a href="/none/">', "/none/"],
    ["a missing full address", "<img src='https://tulis-app.com/b'>", "/b"],
    ["a missing poster", "<video poster=p.jpg>", "p.jpg"],
    ["a missing part", '<a href="../#none">', "../#none"],
    ["a way out of the site", '<a href="/../../package.json">', "package.json"],
    ["an encoded way out", '<a href="..%2F..%2Fpackage.json">', "package"],
    ["a broken encoding", '<a href="/%E0%A4%A">', "%E0"],
    ["an outside script", `<SCRIPT SRC="${OUT}" src="/"></SCRIPT>`, OUT],
    ["a shape in a drawing", `<svg><use href="${OUT}"/></svg>`, OUT],
    ["a base address", `<base href="${OUT}">`, OUT],
    ["a picture size", `<img srcset="a%20b&amp;c.png 1x, ${OUT} 2x">`, OUT],
    ["a style sheet", `<link rel="stylesheet" href="${OUT}">`, OUT],
    ["a frame with no scheme", '<iframe src="//example.com/x">', "//example"],
    ["a style block", `<style>@import "${OUT}";</style>`, OUT],
    [
      "a style after text on two lines",
      `<style>a{b:"\\\n"}c{d:url(${OUT});b:""}</style>`,
      OUT,
    ],
    [
      "a style attribute",
      `<p style="background:url(&quot;${OUT}&quot;)">`,
      OUT,
    ],
  ])("reports %s", (_, body, address) => {
    const problems = findProblems(site(body));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^a\/index\.html: /);
    expect(problems[0]).toContain(address);
  });

  it("reports what a style sheet file loads", () => {
    const css = `@font-face{src:url( '${OUT}' )}a{b:url(none.woff2)}`;
    expect(findProblems(site("", css))).toEqual([
      'a/style.css: "https://example.com/x" loads from another site.',
      'a/style.css: "none.woff2" points to a file that isn\'t on the website.',
    ]);
  });

  it.each([
    ["a link to another site", `<a href="${OUT}"><a href="mailto:a@b.c">`],
    ["a canonical address", `<link rel="canonical" href="${OUT}">`],
    ["data written in the page", '<img src="data:image/png;base64,AA==">'],
    ["a folder, with or without a slash", '<a href="/a"><a href="/a/">'],
    ["this site by its full address", '<a href="https://tulis-app.com/#top">'],
    [
      "a part of the same page",
      '<a href="#x%20y"><i id="x y"></i><a href="#">',
    ],
    ["an encoded file name", '<img src="a%20b&#38;c.png?v=1">'],
    ["a comment", `<!-- <img src="${OUT}"> -->`],
    ["text in a script", `<script>"<img src='${OUT}'>"</script>`],
    ["an angle bracket inside a value", `<p title="> <img src='${OUT}'>">`],
    ["text in a style block", `<style>/*url(a)*/b{c:"url(${OUT})"}</style>`],
  ])("accepts %s", (_, body) => {
    expect(findProblems(site(body))).toEqual([]);
  });
});

describe("LinkedIn posts", () => {
  const post =
    "https://www.linkedin.com/embed/feed/update/urn:li:ugcPost:7541802577563381760?collapsed=1";
  const frame = (src: string): string => `<iframe src="${src}"></iframe>`;
  const problemsOn = (page: string, body: string): string[] =>
    findProblems(new Map([...site(""), [page, body]]));

  it("accepts a post in a frame on the Media page", () => {
    expect(problemsOn("media/index.html", frame(post))).toEqual([]);
  });

  it("reports the same frame on another page", () => {
    expect(problemsOn("media/a/index.html", frame(post))).toEqual([
      `media/a/index.html: "${post}" loads from another site.`,
    ]);
  });

  it.each([
    ["a lookalike host", frame(post.replace(".com/", ".com.example.com/"))],
    ["an address without https", frame(post.replace("https:", "http:"))],
    ["another LinkedIn path", frame(post.replace("embed/", ""))],
    ["text after the address", frame(`${post}&x=1`)],
    ["text before the address", frame(` ${post}`)],
    ["a frame with its own page in it", frame(`${post}" srcdoc="<p>`)],
    ["the address as a script", `<script src="${post}"></script>`],
  ])("reports %s on the Media page", (_, body) => {
    expect(problemsOn("media/index.html", body)).toEqual([
      expect.stringMatching(/loads from another site\.$/),
    ]);
  });
});

describe("checkBuiltSite", () => {
  it("fails an empty build", () => {
    expect(checkBuiltSite(tempFolder())).toEqual([
      "index.html: the website has no front page.",
    ]);
  });

  it("does not follow a link out of the folder", () => {
    const dist = tempFolder();
    const elsewhere = tempFolder();
    writeFileSync(join(elsewhere, "index.html"), "secret");
    mkdirSync(join(dist, "a"));
    writeFileSync(join(dist, "a/index.html"), '<a href="/out/">');
    writeFileSync(join(dist, "index.html"), '<a href="/a/">');
    symlinkSync(elsewhere, join(dist, "out"), "junction");

    expect(checkBuiltSite(dist)).toEqual([
      'a/index.html: "/out/" points to a file that isn\'t on the website.',
    ]);
  });
});
