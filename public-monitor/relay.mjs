// Standalone signed presence directory. No process control or Cell runtime.
import http from "node:http";
import { createHash, createPublicKey, verify } from "node:crypto";
import { pathToFileURL } from "node:url";

export function directory(limit=4096) {
  const entries=new Map();
  const sweep=setInterval(()=>{
    for (const [id,item] of entries) if (item.time<Date.now()-60000) entries.delete(id);
  },30000).unref();
  const server=http.createServer(async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    res.setHeader("Content-Type","application/json");
    try {
      const id=req.url.slice(1);
      if (!/^[a-f0-9]{64}$/.test(id)) return res.writeHead(400).end();
      const last=entries.get(id);
      if (req.method==="GET") {
        if (!last || Date.now()-last.time>60000) return res.writeHead(404).end();
        return res.end(last.body);
      }
      if (req.method!=="POST") return res.writeHead(405).end();
      let body="";
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body+=chunk;
        if (body.length>8192) return res.writeHead(413).end();
      }
      const {key,payload,signature}=JSON.parse(body);
      const publicKey=createPublicKey(key);
      if (publicKey.asymmetricKeyType!=="ed25519" ||
          createHash("sha256").update(key).digest("hex")!==id ||
          !verify(null,Buffer.from(payload),publicKey,Buffer.from(signature,"base64")))
        return res.writeHead(403).end();
      const {time,type}=JSON.parse(payload);
      if (type!=="presence" || !Number.isSafeInteger(time) || Math.abs(Date.now()-time)>30000 ||
          time<=(entries.get(id)?.time ?? 0)) return res.writeHead(409).end();
      if (!entries.has(id) && entries.size>=limit) return res.writeHead(503).end();
      entries.set(id,{body:JSON.stringify({key,payload,signature}),time});
      res.end("{}");
    } catch { res.writeHead(400).end(); }
  });
  server.on("close",()=>clearInterval(sweep));
  return server;
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  directory().listen(Number(process.argv[2] ?? 5399),"127.0.0.1",()=>console.log("Cell Monitor · directory"));
