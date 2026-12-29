/** Starts everything for a demo: testnet setup if needed, both sample shops, the engine and the web app. */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const shopsOnly = process.argv.includes("--shops-only");

const setup = spawnSync("pnpm", ["-s", "setup:testnet"], { cwd: ROOT, stdio: "inherit" });
if (setup.status !== 0) process.exit(1);

const services: [name: string, folder: string, script: string][] = [
  ["careful", "examples/careful-shop", "start"],
  ["naive", "examples/naive-shop", "start"],
];
if (!shopsOnly) {
  services.push(["engine", "packages/engine", "start"]);
  if (existsSync(`${ROOT}apps/web/package.json`)) services.push(["web", "apps/web", "dev"]);
  else process.stdout.write("apps/web is not here yet, so only the API and shops will start\n");
}

let stopping = false;
const children = services.map(([name, folder, script]) => {
  // Its own process group, so stopping it also stops what pnpm started.
  const child = spawn("pnpm", ["-s", "run", script], {
    cwd: ROOT + folder,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (chunk: Buffer) => {
      for (const line of chunk.toString().split("\n")) {
        if (line.trim()) process.stdout.write(`[${name}] ${line}\n`);
      }
    });
  }
  child.on("exit", (code) => {
    if (stopping) return;
    process.stderr.write(`[${name}] stopped with code ${code}, so the demo is stopping\n`);
    stopAll(1);
  });
  return child;
});

process.on("SIGINT", () => stopAll(0));
process.on("SIGTERM", () => stopAll(0));

function stopAll(code: number): void {
  if (stopping) return;
  stopping = true;
  for (const child of children) stopGroup(child);
  process.exitCode = code;
}

function stopGroup({ pid, exitCode }: ChildProcess): void {
  if (pid === undefined || exitCode !== null) return;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    // It had already stopped.
  }
}
