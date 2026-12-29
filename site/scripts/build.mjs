// Makes the generated pages from docs/, then runs Astro with its usage data
// and update check turned off. No shell is used.
import { spawnSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";

const command = process.argv[2];
if (!["build", "dev", "preview"].includes(command)) {
  console.error("Usage: node scripts/build.mjs build|dev|preview");
  process.exit(2);
}

const site = fileURLToPath(new URL("..", import.meta.url));

function run(args) {
  const result = spawnSync(process.execPath, args, {
    cwd: site,
    stdio: "inherit",
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
      ASTRO_DISABLE_UPDATE_CHECK: "true",
    },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (command !== "preview") {
  run([fileURLToPath(new URL("../../scripts/site/main.ts", import.meta.url))]);
}

const astro = new URL(
  "./bin/astro.mjs",
  import.meta.resolve("astro/package.json"),
);
run([fileURLToPath(astro), command]);

// A broken link or anything loaded from another site stops the build.
if (command === "build") {
  run([
    fileURLToPath(new URL("../../scripts/site/check-main.ts", import.meta.url)),
  ]);
}
