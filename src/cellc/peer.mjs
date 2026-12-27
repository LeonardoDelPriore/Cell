import { MACHINE_VERSION } from "./version.mjs";
import { bridgeCredentials, peerServer } from "./transport.mjs";
import { hostStream } from "./host.mjs";

const [id, port = "5190", address = "127.0.0.1"] = process.argv.slice(2);
if (!/^[\w.-]+$/.test(id ?? "") || !/^\d+$/.test(port) || Number(port) > 65535)
  throw new Error("Uso: node src/cellc/peer.mjs MACHINE [porta] [indirizzo]");

const server = peerServer(bridgeCredentials(), socket => {
  hostStream(socket, {id, version:MACHINE_VERSION});
});
server.listen(Number(port), address, () => {
  console.log("Cell Machine " + id + " · mTLS " + address + ":" + server.address().port);
});
