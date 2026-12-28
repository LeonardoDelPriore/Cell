import fs from "node:fs";
import { Archive, generateKeys, nodeServer, sync } from "./chain.mjs";

const [dir,key,port="5290",address="127.0.0.1",...nodes]=process.argv.slice(2);
if (!key) throw Error("Uso: blockchain.mjs keygen file | directory chiave.pub [porta] [indirizzo] [nodi...]");
if (dir==="keygen") generateKeys(key);
else {
  const store=new Archive(dir,fs.readFileSync(key,"utf8"));
  const server=nodeServer(store,address!=="127.0.0.1");
  server.listen(Number(port),address,()=>{
    console.log("Cell Blockchain",server.address());
    process.send?.({action:"ready"});
  });
  if (process.send) {
    process.on("disconnect",()=>process.exit(0));
    process.on("message",msg=>{if(msg.action==="stop") process.exit(0);});
  }
  async function replicate() {
    for (const node of nodes) {
      try { await sync(store,node); }
      catch (error) { console.error(node,error.message); }
    }
    setTimeout(replicate,5000).unref();
  }
  if (nodes.length) replicate();
}
