/** llms.txt (see llmstxt.org) and llms-full.txt, for AI tools. */
import { copyAddress, pageAddress, REPO_FILES, SITE } from "./links.ts";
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

/** Goes into every file made for AI tools, so copied text keeps its terms. */
export const LICENCES = `## Licences

Refer to these licences before you copy or reuse any of this:

- [CC BY 4.0](${REPO_FILES}/docs/LICENSE): Tulis Academy, these docs. You may share and adapt them if you credit Tulis Academy, link to this licence, and say if you changed anything.
- [FSL-1.1-MIT](${REPO_FILES}/LICENSE): Tulis, the software. Among other terms, you may not offer it to others in a commercial product or service that competes with Tulis. Each version is also available under the MIT licence two years after its release.
- [All rights reserved](${REPO_FILES}/site/LICENSE): the source of the Tulis website, except the Academy pages, fonts and packages.
`;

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
  return [
    "# Tulis",
    `> ${SUMMARY}`,
    `## Tulis Academy\n\n${line(home)}`,
    ...blocks,
    LICENCES,
  ].join("\n\n");
}

export function makeLlmsFull(pages: readonly CopiedPage[]): string {
  const texts = pages.map(
    (page) =>
      `# ${page.title}\n\nSource: ${SITE}${pageAddress(page.path)}\n\n${page.body}`,
  );
  // First, because a tool may read only the start of a long file.
  return [`# About this file\n\n${LICENCES}`, ...texts].join("\n");
}
