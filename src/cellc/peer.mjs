import fs from "node:fs";
const fsTime=file=>fs.statSync(file,{throwIfNoEntry:false})?.mtimeMs;
import { pathToFileURL } from "node:url";
import { MACHINE_VERSION } from "./version.mjs";
import { bridgeCredentials, peerServer } from "./transport.mjs";
import { hostStream, pauseHost, resumeHost, restoreHost } from "./host.mjs";
import { Recovery } from "./recovery.mjs";
import { supervise } from "./service.mjs";

export async function servePeer(config) {
  const {id,peer:{port=5190,address="127.0.0.1"}}=config;
  if (!/^[\w.-]+$/.test(id ?? "") || !/^\d+$/.test(port) || Number(port)>65535)
    throw Error("Uso: node src/cellc/peer.mjs MACHINE [porta] [indirizzo]");
  const identity={id,version:MACHINE_VERSION,sessions:new Map()};
  const server=peerServer(bridgeCredentials(),socket=>hostStream(socket,identity));
  const recovery=config.state && new Recovery(config);
  identity.services=()=>({
    monitor:process.env.CELL_MONITOR_ID || null, monitorUrl:process.env.CELL_MONITOR_URL || null,
    blockchain:[...(recovery?.activeNodes ?? [])],
    checkpoint:recovery && fsTime(config.state)
  });
  const saved=recovery && await recovery.load();
  if (saved) restoreHost(identity,saved);
  server.listen(Number(port),address,()=>console.log("Cell Machine",id,"mTLS",address,server.address().port));
  if (recovery) await supervise(recovery,{
    pause:()=>pauseHost(identity),
    apply(snapshot) {
      for (const link of identity.sessions.values()) {
        const session=snapshot.sessions.find(s=>s.link.token===link.token);
        if (session) link.applyReplicas(session.replicas);
      }
    },
    resume:()=>resumeHost(identity)
  });
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [id,port,address]=process.argv.slice(2);
  await servePeer({id,peer:{port,address},state:process.env.CELL_PEER_STATE,
    interval:Number(process.env.CELL_CHECKPOINT_MS ?? 5000)});
}
