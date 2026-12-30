import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface OpenShop {
  url: string;
  close: () => void;
}

/** Starts a shop's server on this computer only. Port 0 means any free port. */
export async function openShop(server: Server, port: number, stopWatching: () => void): Promise<OpenShop> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject).listen(port, "127.0.0.1", resolve);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => {
      stopWatching();
      server.close();
      server.closeAllConnections();
    },
  };
}
