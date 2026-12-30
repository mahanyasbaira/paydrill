import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = new URL("../../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const readme = read("README.md");
const settingsIn = (text: string) => [...new Set(text.match(/PAYDRILL_[A-Z]+(?:_[A-Z]+)*/g))].sort();

/** The names setup really writes. Each sample shop's three are built from its name. */
const saved = (() => {
  const [, block] = /saveEnv\(path, \{([\s\S]*?)\n  \}\);/.exec(read("packages/engine/src/setup/setup.ts"))!;
  const perShop = [...block!.matchAll(/PAYDRILL_\$\{name\}_([A-Z]+)/g)].map(([, field]) => field);
  const shops = ["CAREFUL", "NAIVE"].flatMap((shop) => perShop.map((field) => `PAYDRILL_${shop}_${field}`));
  return [...settingsIn(block!), ...shops].sort();
})();

test("the README names exactly the settings that setup saves, plus the optional RPC server", () => {
  expect(saved).toHaveLength(13);
  expect(settingsIn(readme)).toEqual([...saved, "PAYDRILL_RPC_URL"].sort());
  expect(read("packages/engine/src/config.ts") + read("examples/shop-kit/src/config.ts")).toContain("PAYDRILL_RPC_URL");
});

test("every script the README runs exists", () => {
  const scripts = Object.keys(JSON.parse(read("package.json")).scripts);
  const web = Object.keys(JSON.parse(read("apps/web/package.json")).scripts);
  const lines = [...readme.matchAll(/```sh\n([\s\S]*?)```/g)].flatMap(([, block]) => block!.split("\n"));
  const commands = [...lines, ...[...readme.matchAll(/`(pnpm [^`]+)`/g)].map(([, command]) => command!)];
  for (const command of commands) {
    const [, inWeb] = /^pnpm --filter @paydrill\/web (\S+)/.exec(command) ?? [];
    const [, inRoot] = /^pnpm (?:-s )?([a-z][\w:]*)/.exec(command) ?? [];
    if (inWeb) expect(web).toContain(inWeb);
    else if (inRoot && inRoot !== "install") expect(scripts).toContain(inRoot);
  }
});

test("every file the README links to exists", () => {
  const links = [...readme.matchAll(/\]\((?!http|#)([^)#]+)/g)].map(([, path]) => path!);
  expect(links.length).toBeGreaterThan(5);
  expect(links.filter((path) => !existsSync(new URL(path, root)))).toEqual([]);
});

test("the results table matches the reports it links to", () => {
  const words: Record<string, string> = { pass: "pass", fail: "**mismatch**", skipped: "skipped" };
  const reports = ["careful-shop-matched", "naive-shop-matched", "muxledger-8cda63f"].map((name) => JSON.parse(read(`docs/evidence/${name}.json`)));
  for (const [index, { title }] of reports[0].results.entries()) {
    const cells = readme.split("\n").find((line) => line.startsWith(`| ${index + 1} | ${title} |`))?.split(" | ").slice(2);
    expect(cells, title).toHaveLength(3);
    reports.forEach(({ results }, column) => {
      const { verdict, txHashes } = results[index];
      expect(cells![column]).toContain(words[verdict]);
      if (txHashes[0]) expect(cells![column]).toContain(txHashes[0]);
    });
  }
});

test("the adapter listens on the port the README drills", () => {
  const [, port] = /process\.env\.PORT \?\? (\d+)/.exec(read("docs/adapter-example.mjs"))!;
  expect(readme).toContain(`pnpm drill --target http://127.0.0.1:${port}`);
});

test("the README's command turns the saved asset into its contract ID", () => {
  const [, script] = /exec node -p '([^']+contractId[^']+)'/.exec(readme)!;
  // The asset of the saved reports, in a folder as deep as the real one. No real .env is read.
  const [code, issuer] = JSON.parse(read("docs/evidence/careful-shop-matched.json")).metadata.asset.split(":");
  const engine = fileURLToPath(new URL("packages/engine/", root));
  const folder = mkdtempSync(join(engine, "node_modules", ".readme-"));
  try {
    writeFileSync(join(folder, ".env"), `PAYDRILL_ASSET_CODE="${code}"\nPAYDRILL_ASSET_ISSUER="${issuer}"\n`);
    const id = execFileSync(process.execPath, ["-p", script!.replace("../../.env", ".env")], { cwd: folder, encoding: "utf8", env: { PATH: process.env.PATH } });
    expect(id.trim()).toBe("CBSCFLL6IJVHIC2C7V5MLVN6GEN27BHDWWIEJI4ICM7G5QYM73NYZUWV");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  // It starts a second Node, which takes longer than the usual 5 s on a busy computer.
}, 30_000);
