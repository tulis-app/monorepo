import { fileURLToPath } from "node:url";
import { checkBuiltSite } from "./check-built-site.ts";

const dist = fileURLToPath(new URL("../../site/dist", import.meta.url));
const problems = checkBuiltSite(dist);

if (problems.length === 0) {
  console.log("Checked the built website: no broken or outside addresses.");
} else {
  for (const problem of problems) console.error(problem);
  console.error(`Problems in the built website: ${String(problems.length)}.`);
  process.exitCode = 1;
}
