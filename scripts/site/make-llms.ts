/** llms.txt (see llmstxt.org) and llms-full.txt, for AI tools. */
import { copyAddress, pageAddress, SITE } from "./links.ts";
import type { Section } from "./make-sidebar.ts";

export interface CopiedPage {
  path: string;
  title: string;
  description: string;
  /** Markdown under the `#` title, with full web addresses. */
  body: string;
}

const SUMMARY =
  "Tulis checks new docs against the house style in the docs you've already published. These pages are Tulis Academy, its documentation.";

export function makeLlms(
  home: CopiedPage,
  sections: readonly Section[],
  pages: ReadonlyMap<string, CopiedPage>,
): string {
  const line = (page: CopiedPage): string =>
    `- [${page.title.replace(/[[\]]/g, "\\$&")}](${copyAddress(page.path)}): ${page.description}`;
  const blocks = sections.map((section) => {
    const lines = section.groups
      .flatMap((group) => group.pages)
      .flatMap((path) => {
        const page = pages.get(path);
        return page === undefined ? [] : [line(page)];
      });
    return `## ${section.label}\n\n${lines.join("\n")}`;
  });
  return `${["# Tulis", `> ${SUMMARY}`, `## Tulis Academy\n\n${line(home)}`, ...blocks].join("\n\n")}\n`;
}

export function makeLlmsFull(pages: readonly CopiedPage[]): string {
  return pages
    .map(
      (page) =>
        `# ${page.title}\n\nSource: ${SITE}${pageAddress(page.path)}\n\n${page.body}`,
    )
    .join("\n");
}
