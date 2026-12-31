/**
 * Checks the built website: every link inside the site leads somewhere, and no
 * page loads anything from another site. The one exception is a LinkedIn post
 * shown in a frame on the Media page.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SITE } from "./links.ts";

/** An address a page or a style sheet names. */
interface Address {
  value: string;
  /** True when the browser loads it by itself, false for a link to select. */
  loaded: boolean;
  /** True for the page a frame shows, which `srcdoc` would replace. */
  frame?: boolean;
}

interface Page {
  addresses: Address[];
  ids: Set<string>;
}

// What a <link> can name without the browser loading it.
const NOT_LOADED = new Set([
  "alternate",
  "author",
  "license",
  "me",
  "next",
  "prev",
  "sitemap",
]);

const POSTS_PAGE = "media/index.html";
const LINKEDIN_POST =
  /^https:\/\/www\.linkedin\.com\/embed\/feed\/update\/urn:li:(?:activity|share|ugcPost):\d+\?collapsed=1$/;

const NAMED = new Map([
  ["amp", "&"],
  ["apos", "'"],
  ["gt", ">"],
  ["lt", "<"],
  ["quot", '"'],
]);

function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,4});/gi,
    (whole: string, name: string) => {
      if (!name.startsWith("#")) return NAMED.get(name) ?? whole;
      const hex = name[1] === "x" || name[1] === "X";
      const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    },
  );
}

/** The addresses in `url(...)` and `@import`, skipping comments and text. */
function cssAddresses(css: string): Address[] {
  const token =
    /\/\*[\s\S]*?(?:\*\/|$)|(?:@import\s*(?:url\(\s*)?|url\(\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'();]+))|"(?:[^"\\\n]|\\[\s\S])*"?|'(?:[^'\\\n]|\\[\s\S])*'?/gi;
  const addresses: Address[] = [];
  for (const [, double, single, bare] of css.matchAll(token)) {
    const value = double ?? single ?? bare;
    // url(#name) points at a shape in the same page.
    if (value !== undefined && !value.startsWith("#")) {
      addresses.push({ value, loaded: true });
    }
  }
  return addresses;
}

/** The addresses in a list of picture sizes: "a.png 1x, b.png 2x". */
function srcsetAddresses(list: string): Address[] {
  const next = /[\s,]*(\S+)/y;
  const addresses: Address[] = [];
  let found = next.exec(list);
  while (found !== null) {
    const word = found[1] ?? "";
    let end = word.length;
    while (word[end - 1] === ",") end -= 1;
    addresses.push({ value: word.slice(0, end), loaded: true });
    // Without a comma at its end, a size such as "2x" follows the address.
    if (end === word.length) {
      const comma = list.indexOf(",", next.lastIndex);
      next.lastIndex = comma === -1 ? list.length : comma;
    }
    found = next.exec(list);
  }
  return addresses;
}

function tagAddresses(tag: string, attrs: Map<string, string>): Address[] {
  const addresses: Address[] = [];
  const add = (name: string, loaded: boolean): void => {
    const value = attrs.get(name);
    if (value !== undefined) addresses.push({ value, loaded });
  };

  if (tag === "a" || tag === "area") {
    add("href", false);
  } else if (tag === "link") {
    const rel = (attrs.get("rel") ?? "").toLowerCase().trim().split(/\s+/);
    // The canonical address names the page itself; the 404 page's has no file.
    if (!rel.includes("canonical")) {
      add(
        "href",
        rel.some((word) => !NOT_LOADED.has(word)),
      );
    }
  } else {
    // <base> too: it moves every address on the page.
    add("href", true);
    add("xlink:href", true);
  }
  const src = attrs.get("src");
  if (src !== undefined) {
    const frame = tag === "iframe" && !attrs.has("srcdoc");
    addresses.push({ value: src, loaded: true, frame });
  }
  add("poster", true);
  if (tag === "object") add("data", true);
  for (const name of ["srcset", "imagesrcset"]) {
    addresses.push(...srcsetAddresses(attrs.get(name) ?? ""));
  }
  addresses.push(...cssAddresses(attrs.get("style") ?? ""));
  return addresses;
}

/** One pass over a page's tags. Comments and script text are not read. */
function readPage(html: string): Page {
  const page: Page = { addresses: [], ids: new Set() };
  const start = /<!--|<([a-z][^\s/>]*)/gi;
  const attribute =
    /[\s/]*([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
  let found = start.exec(html);
  while (found !== null) {
    const tag = found[1]?.toLowerCase();
    if (tag === undefined) {
      const close = html.indexOf("-->", start.lastIndex);
      start.lastIndex = close === -1 ? html.length : close + 3;
    } else {
      const attrs = new Map<string, string>();
      let end = start.lastIndex;
      attribute.lastIndex = end;
      let pair = attribute.exec(html);
      while (pair !== null) {
        const [, name = "", double, single, bare] = pair;
        const key = name.toLowerCase();
        // Browsers use the first of two attributes with the same name.
        if (!attrs.has(key)) {
          attrs.set(key, decodeEntities(double ?? single ?? bare ?? ""));
        }
        end = attribute.lastIndex;
        pair = attribute.exec(html);
      }
      start.lastIndex = end;
      const id = attrs.get("id");
      if (id !== undefined) page.ids.add(id);
      page.addresses.push(...tagAddresses(tag, attrs));
      if (tag === "script" || tag === "style") {
        const closing = new RegExp(`</${tag}`, "gi");
        closing.lastIndex = end;
        const close = closing.exec(html)?.index ?? html.length;
        if (tag === "style") {
          page.addresses.push(...cssAddresses(html.slice(end, close)));
        }
        start.lastIndex = close;
      }
    }
    found = start.exec(html);
  }
  return page;
}

/**
 * What is wrong with the built website. `files` holds every file in it by its
 * path, with "/" between folders, and the text of each page and style sheet.
 * Addresses are only looked up in this list, so none can lead outside it.
 */
export function findProblems(files: ReadonlyMap<string, string>): string[] {
  const pages = new Map<string, Page>();
  for (const [path, text] of files) {
    if (path.endsWith(".html")) pages.set(path, readPage(text));
  }
  const problems = new Set<string>();
  if (!files.has("index.html")) {
    problems.add("index.html: the website has no front page.");
  }

  const check = (from: string, { value, loaded, frame }: Address): void => {
    const report = (why: string): void => {
      problems.add(`${from}: "${value}" ${why}.`);
    };
    const base = `${SITE}/${from.split("/").map(encodeURIComponent).join("/")}`;
    const url = URL.parse(value, base);
    if (url === null) {
      report("isn't a valid address");
      return;
    }
    if (url.protocol === "data:") return;
    if (url.origin !== SITE) {
      // The text as written is matched, not the address a browser makes of it.
      const post =
        frame === true && from === POSTS_PAGE && LINKEDIN_POST.test(value);
      if (loaded && !post) report("loads from another site");
      return;
    }
    let path: string;
    let part: string;
    try {
      path = decodeURIComponent(url.pathname).slice(1);
      part = decodeURIComponent(url.hash.slice(1));
    } catch {
      report("isn't a valid address");
      return;
    }
    const folder = path === "" || path.endsWith("/") ? path : `${path}/`;
    const target = files.has(path) ? path : `${folder}index.html`;
    if (!files.has(target)) {
      report("points to a file that isn't on the website");
      return;
    }
    const ids = pages.get(target)?.ids;
    if (part !== "" && ids !== undefined && !ids.has(part)) {
      report("points to a part of the page that isn't there");
    }
  };

  for (const [path, text] of files) {
    const addresses = path.endsWith(".css")
      ? cssAddresses(text)
      : (pages.get(path)?.addresses ?? []);
    for (const address of addresses) check(path, address);
  }
  return [...problems].sort();
}

/** Reads the built website in `dist` and checks it. Links are not followed. */
export function checkBuiltSite(dist: string): string[] {
  const files = new Map<string, string>();
  const read = (folder: string): void => {
    const entries = readdirSync(join(dist, folder), { withFileTypes: true });
    for (const entry of entries) {
      const path = folder === "" ? entry.name : `${folder}/${entry.name}`;
      if (entry.isDirectory()) read(path);
      else if (entry.isFile()) {
        const text = /\.(?:html|css)$/.test(path);
        files.set(path, text ? readFileSync(join(dist, path), "utf8") : "");
      }
    }
  };
  read("");
  return findProblems(files);
}
