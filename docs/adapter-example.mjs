// The two endpoints Paydrill needs, in front of your own code. Node 22.12+, no packages.
// Run it only next to a TESTNET copy of your system: it creates customers without a login.
//
//   node adapter-example.mjs ./your-system.mjs
//
// your-system.mjs exports two functions that call the code you want to test:
//
//   openCustomer(customerId)    -> the customer's deposit details, see the README
//   creditedStroops(customerId) -> what YOUR system credited them so far, as a BigInt,
//                                  or null for a customer you don't know
//
// Don't work out credits here. If the adapter does the matching, you test the adapter.
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const { openCustomer, creditedStroops } = await import(pathToFileURL(resolve(process.argv[2])).href);
const PORT = Number(process.env.PORT ?? 4500);

async function answer(request) {
  if (request.method === "POST" && request.url === "/drill/customers") {
    let body = "";
    for await (const chunk of request) body += chunk;
    const { customerId } = JSON.parse(body);
    if (typeof customerId !== "string" || !customerId) return [400, { error: "customerId is required" }];
    return [200, await openCustomer(customerId)];
  }

  const customerId = /^\/drill\/customers\/([^/]+)\/balance$/.exec(request.url)?.[1];
  if (request.method === "GET" && customerId) {
    const credited = await creditedStroops(decodeURIComponent(customerId));
    if (credited === null) return [404, { error: "Unknown customer" }];
    return [200, { creditedStroops: credited.toString() }];
  }
  return [404, { error: "Not found" }];
}

createServer(async (request, response) => {
  const [status, body] = await answer(request).catch((error) => [500, { error: error.message }]);
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}).listen(PORT, "127.0.0.1", () => console.log(`Adapter ready on http://127.0.0.1:${PORT}`));
