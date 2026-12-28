/** The sidebar, in the order the home page lists the pages. */
import {
  DocsError,
  HOME_PAGE,
  resolveLink,
  rewriteLinks,
  routeOf,
  type Repo,
} from "./links.ts";
import { splitLines } from "./markdown.ts";

export interface Group {
  /** Undefined for pages listed straight under a section. */
  label: string | undefined;
  pages: string[];
}

export interface Section {
  label: string;
  groups: Group[];
}

const FOLDERS: Readonly<Record<string, string>> = {
  learn: "Learn",
  "how-to": "How-to guides",
  reference: "Reference",
  miscellaneous: "Miscellaneous",
};
const SECTIONS = Object.values(FOLDERS);

export function readSections(repo: Repo): Section[] {
  const sections: Section[] = [];
  let section: Section | undefined;
  let group: Group | undefined;
  for (const line of splitLines(repo.pages.get(HOME_PAGE) ?? "")) {
    if (line.code) continue;
    const heading = /^(##|###) (.*)$/.exec(line.text);
    if (heading !== null) {
      const label = (heading[2] ?? "").trim();
      if (heading[1] === "##") {
        section = SECTIONS.includes(label) ? { label, groups: [] } : undefined;
        if (section !== undefined) sections.push(section);
        group = undefined;
      } else if (section !== undefined) {
        group = { label, pages: [] };
        section.groups.push(group);
      }
      continue;
    }
    const link = /^- \[[^\]]*\]\(([^()\s]+)\)/.exec(line.text)?.[1];
    if (section === undefined || link === undefined) continue;
    const target = resolveLink(HOME_PAGE, link, repo);
    if (target.kind !== "page") continue;
    if (group === undefined) {
      group = { label: undefined, pages: [] };
      section.groups.push(group);
    }
    group.pages.push(target.path);
  }

  addUnlisted(sections, repo);
  return sections;
}

/**
 * A page the home page only mentions in its text goes at the end of the section
 * for its folder. A page the home page doesn't link to stops the build.
 */
function addUnlisted(sections: Section[], repo: Repo): void {
  const linked = new Set<string>();
  rewriteLinks(repo.pages.get(HOME_PAGE) ?? "", (link) => {
    const target = resolveLink(HOME_PAGE, link, repo);
    if (target.kind === "page") linked.add(target.path);
    return link;
  });
  const listed = new Set(pagesInOrder(sections));
  for (const page of [...repo.pages.keys()].sort()) {
    if (listed.has(page)) continue;
    const label = FOLDERS[page.split("/")[1] ?? ""];
    const section = sections.find((one) => one.label === label);
    if (!linked.has(page) || section === undefined) {
      throw new DocsError(
        `${page}: list this page under ${SECTIONS.join(", ")} on ${HOME_PAGE}.`,
      );
    }
    section.groups.push({ label: undefined, pages: [page] });
  }
}

/** The home page first, then every page as the sidebar shows it. */
export function pagesInOrder(sections: readonly Section[]): string[] {
  const pages = sections.flatMap((section) =>
    section.groups.flatMap((group) => group.pages),
  );
  return [...new Set([HOME_PAGE, ...pages])];
}

type SidebarItem =
  { slug: string; label?: string } | { label: string; items: SidebarItem[] };

function item(page: string): SidebarItem {
  return { slug: `academy/${routeOf(page)}` };
}

/** The sidebar in the shape Starlight's settings take. */
export function makeSidebar(sections: readonly Section[]): SidebarItem[] {
  return [
    { slug: "academy", label: "Academy home" },
    ...sections.map((section) => ({
      label: section.label,
      items: section.groups.flatMap((group) =>
        group.label === undefined
          ? group.pages.map(item)
          : [{ label: group.label, items: group.pages.map(item) }],
      ),
    })),
  ];
}
