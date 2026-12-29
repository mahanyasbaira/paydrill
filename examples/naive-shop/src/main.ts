/** Naive Shop: a SAMPLE we wrote for Paydrill with mistakes on purpose, not a real company. */
import { openNaiveShop } from "./shop.ts";

const { url } = await openNaiveShop(4202);
process.stdout.write(`Naive Shop (sample) ready on ${url}\n`);
