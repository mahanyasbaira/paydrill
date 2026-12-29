// Builds one self-contained function in the layout `vercel deploy --prebuilt` expects.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { build } from "esbuild";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const commit = git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain", "-uno") ? "-dirty" : "");
const output = new URL(".vercel/output/", import.meta.url).pathname.replaceAll("%20", " ");
const folder = `${output}functions/api/drill.func/`;
rmSync(output, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });

await build({
  entryPoints: ["src/function.ts"],
  outfile: `${folder}index.mjs`,
  bundle: true,
  minify: true,
  platform: "node",
  target: "node22",
  format: "esm",
  define: { ENGINE_COMMIT: JSON.stringify(commit) },
  // Some packages inside still call require().
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});
const write = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
write(`${folder}.vc-config.json`, {
  runtime: "nodejs22.x",
  handler: "index.mjs",
  launcherType: "Nodejs",
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
  maxDuration: 300,
});
write(`${output}config.json`, { version: 3, routes: [{ handle: "filesystem" }, { src: "/.*", status: 404 }] });
process.stdout.write(`Built the live drill from ${commit}\n`);
