// Runs Vitest with the Windows drive letter of the working directory in upper case.
//
// VS Code terminals and git hooks often start processes in "d:\…". With a lower-case drive letter Vitest 5
// loads its own runner twice and every suite fails with "Cannot read properties of undefined (reading
// 'config')" at the first describe(). Vitest reads the working directory before vite.config.ts is loaded,
// so the fix has to happen here, before Vitest starts: in a child process whose cwd is normalised.
import { spawnSync } from "node:child_process";
import path from "node:path";

const cwd = process.cwd().replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const bin = path.join(cwd, "node_modules", "vitest", "vitest.mjs");
const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], {
  cwd,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
