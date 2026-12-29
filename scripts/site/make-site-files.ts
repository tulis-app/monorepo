/** Everything the website generates from docs/, worked out in memory. */
import { DocsError, HOME_PAGE, routeOf, type Repo } from "./links.ts";
import {
  LICENCES,
  makeLlms,
  makeLlmsFull,
  type CopiedPage,
} from "./make-llms.ts";
import { makeSidebar, pagesInOrder, readSections } from "./make-sidebar.ts";
import {
  makeCopyBody,
  makeStarlightPage,
  parsePage,
} from "./make-starlight-page.ts";

export const PAGES_FOLDER = "site/src/content/docs/academy";
export const PUBLIC_FOLDER = "site/public/academy";
export const SIDEBAR_FOLDER = "site/src/generated";
export const LLMS_FILE = "site/public/llms.txt";
export const LLMS_FULL_FILE = "site/public/llms-full.txt";

export interface SiteFiles {
  /** Text files to write, by repo path. */
  files: Map<string, string>;
  /** Pictures to copy, from and to repo paths. */
  copies: { from: string; to: string }[];
}

/** A name that is also the page's web address, unchanged. */
const PAGE_NAME = /^(?:[a-z0-9-]+\/)*[a-z0-9-]+$/;

export function makeSiteFiles(repo: Repo): SiteFiles {
  if (!repo.pages.has(HOME_PAGE)) {
    throw new DocsError(`${HOME_PAGE} is missing.`);
  }
  for (const path of repo.pages.keys()) {
    const route = routeOf(path);
    if (
      path !== HOME_PAGE &&
      (!PAGE_NAME.test(route) || /(^|\/)index$/.test(route))
    ) {
      throw new DocsError(
        `${path}: name pages with lowercase letters, numbers and hyphens, and don't name one index.`,
      );
    }
  }

  const sections = readSections(repo);
  const files = new Map<string, string>();
  const copied = new Map<string, CopiedPage>();
  for (const path of pagesInOrder(sections)) {
    const page = parsePage(path, repo.pages.get(path) ?? "");
    const name = routeOf(path) || "index";
    const body = makeCopyBody(path, page, repo);
    files.set(
      `${PAGES_FOLDER}/${name}.md`,
      makeStarlightPage(path, page, repo),
    );
    files.set(
      `${PUBLIC_FOLDER}/${name}.md`,
      `# ${page.title}\n\n${body}\n${LICENCES}`,
    );
    copied.set(path, {
      path,
      title: page.title,
      description: page.description,
      body,
    });
  }

  const home = copied.get(HOME_PAGE);
  if (home !== undefined) {
    files.set(LLMS_FILE, makeLlms(home, sections, copied));
  }
  files.set(LLMS_FULL_FILE, makeLlmsFull([...copied.values()]));
  files.set(
    `${SIDEBAR_FOLDER}/sidebar.json`,
    `${JSON.stringify(makeSidebar(sections), null, 2)}\n`,
  );

  const copies = [...repo.pictures].sort().flatMap((from) => {
    const name = from.replace(/^docs\//, "");
    return [PAGES_FOLDER, PUBLIC_FOLDER].map((folder) => ({
      from,
      to: `${folder}/${name}`,
    }));
  });
  return { files, copies };
}
