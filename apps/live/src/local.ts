/** The same function on this computer, for trying the page before anything is online. */
import { createServer } from "node:http";

const PORT = 4400;
// The built file is what goes online, so it can be tried too: pnpm start -- --built
const isBuilt = process.argv.includes("--built");
const file = isBuilt ? "../.vercel/output/functions/api/drill.func/index.mjs" : "./function.ts";
const { default: handle } = (await import(file)) as typeof import("./function.ts");

createServer((request, response) => void handle(request, response)).listen(PORT, "127.0.0.1", () =>
  process.stdout.write(`Live drill ${isBuilt ? "(built) " : ""}ready on http://127.0.0.1:${PORT}/api/drill\n`),
);
