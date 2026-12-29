import { isSetUp, setUp } from "./setup.ts";
import { messageOf } from "../network.ts";

const log = (message: string) => process.stdout.write(`${message}\n`);

try {
  if (!process.argv.includes("--force") && (await isSetUp())) {
    log("Testnet accounts are ready. Use --force to create new ones.");
  } else {
    await setUp(log);
  }
} catch (error) {
  process.stderr.write(`Setup failed: ${messageOf(error)}\n`);
  process.exitCode = 1;
}
