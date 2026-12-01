// The test command for Stryker (stryker.config.json): builds script/main.js and runs every test of the tools and the templates.
//
// script/test/main.test.mjs runs main.js in its own context (node:vm), the way Modelith runs it in a worker. That context
// cannot see process.env, where Stryker names the change to turn on, so the build puts that name at the top of main.js.
// Outside a Stryker run the name is empty and main.js works as usual.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const active = JSON.stringify(process.env.__STRYKER_ACTIVE_MUTANT__ ?? "");
const run = (command, args, cwd = ".") => {
  const { status } = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
};

// The script template may have been deleted (a rules plugin keeps only rules/).
const script = existsSync("script/modelith-plugin.json");
if (script) run("npm", ["run", "-s", "build", "--", `--banner:js=var __stryker__ = { activeMutant: ${active} };`], "script");
run("node", ["--test", "tools/**/*.test.mjs", ".github/quality/*.test.mjs", ...(script ? ["script/src/**/*.test.ts", "script/test/**/*.test.mjs"] : [])]);
