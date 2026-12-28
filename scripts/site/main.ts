import { fileURLToPath } from "node:url";
import { DocsError } from "./links.ts";
import { writeSite } from "./write-site.ts";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

try {
  const site = writeSite(repoRoot);
  console.log(
    `Made ${String(site.files.size)} files and ${String(site.copies.length)} picture copies from docs/.`,
  );
} catch (error) {
  if (!(error instanceof DocsError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
