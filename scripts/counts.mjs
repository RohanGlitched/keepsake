// One source for the test and code counts quoted in the README and the docs pages.
// Run: node scripts/counts.mjs   (writes docs/counts.json)
// App tests are listed by vitest itself. Program tests are the #[test] functions in
// program/tests/*.rs (they run with `cargo test` in program/, which needs the Solana toolchain,
// so this script counts them rather than running them). Rust lines are program/src only, no tests.
import { execSync } from "node:child_process";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const list = JSON.parse(execSync("npx vitest list --json", { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, shell: true }));
const appFiles = new Set(list.map((t) => relative(root, t.file).replaceAll("\\", "/")));

const walk = (dir, ext) => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? walk(p, ext) : p.endsWith(ext) ? [p] : [];
});
let programTests = 0;
const programNames = [];
for (const f of walk(join(root, "program/tests"), ".rs")) {
  const lines = readFileSync(f, "utf8").split(/\r?\n/);
  lines.forEach((l, i) => {
    if (l.trim() === "#[test]") {
      programTests++;
      const m = lines.slice(i + 1, i + 4).join(" ").match(/fn\s+(\w+)/);
      if (m) programNames.push(m[1]);
    }
  });
}
const rustLines = walk(join(root, "program/src"), ".rs").reduce((n, f) => n + readFileSync(f, "utf8").split(String.fromCharCode(10)).length - 1, 0);

const out = {
  app: { tests: list.length, files: appFiles.size },
  program: { tests: programTests, rustLines, testNames: programNames },
};
const file = join(root, "docs/counts.json");
const text = JSON.stringify(out, null, 2) + "\n";

if (process.argv.includes("--check")) {
  // Fails when docs/counts.json is stale, or the README or program README quote a different number.
  const problems = [];
  let saved = "";
  try { saved = readFileSync(file, "utf8"); } catch { /* missing */ }
  if (saved !== text) problems.push("docs/counts.json is out of date: run node scripts/counts.mjs");
  const readme = readFileSync(join(root, "README.md"), "utf8");
  const want = [`${out.app.files} files, ${out.app.tests} app tests`, `${out.app.tests}%20app%20%2B%20${out.program.tests}%20LiteSVM`, `${out.program.tests} LiteSVM tests`];
  for (const w of want) if (!readme.includes(w)) problems.push(`README.md does not contain "${w}"`);
  if (!readFileSync(join(root, "program/README.md"), "utf8").includes(`${out.program.tests} LiteSVM tests`)) problems.push("program/README.md has a different program test count");
  if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
  console.log("counts ok");
} else {
  writeFileSync(file, text);
  console.log(`app tests ${out.app.tests} in ${out.app.files} files, program tests ${out.program.tests}, program source ${rustLines} lines`);
}
