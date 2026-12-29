/** Careful Shop: a SAMPLE we wrote for Paydrill, not a real company. */
import { openCarefulShop } from "./shop.ts";

const { url } = await openCarefulShop(4201);
process.stdout.write(`Careful Shop (sample) ready on ${url}\n`);
