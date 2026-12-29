import { setupProblem, setUp } from "./setup.ts";
import { messageOf } from "../network.ts";

const log = (message: string) => process.stdout.write(`${message}\n`);

try {
  const problem = process.argv.includes("--force") ? "--force was used." : await setupProblem();
  if (problem === null) {
    log("Testnet accounts are ready. Use --force to create new ones.");
  } else {
    log(`Creating new testnet accounts. Reason: ${problem}`);
    await setUp(log);
  }
} catch (error) {
  process.stderr.write(`Setup failed: ${messageOf(error)}\n`);
  process.exitCode = 1;
}
