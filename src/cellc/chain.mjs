import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import { createHash, createCipheriv, createDecipheriv, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { bridgeCredentials } from "./transport.mjs";

export const digest = data=>createHash("sha256").update(data).digest("hex");
const valid = id=>typeof id==="string" && /^[a-f0-9]{64}$/.test(id);
const limit = 128*1024*1024;
const bytes = s=>Buffer.from(s,"base64");
export function generateKeys(file) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const {privateKey,publicKey} = generateKeyPairSync("ed25519");
  const key = {secret:randomBytes(32).toString("base64"),
    privateKey:privateKey.export({format:"pem",type:"pkcs8"}),
    publicKey:publicKey.export({format:"pem",type:"spki"})};
  fs.writeFileSync(file,JSON.stringify(key),{mode:0o600,flag:"wx"});
  fs.writeFileSync(file+".pub",key.publicKey,{flag:"wx"});
  return key;
}

// Delta over bytes, so an arbitrary change inside a UTF-8 character is safe.
// Every 16th block is self-contained. Parent hashes still cover the history.
export function seal(key,record,previous) {
  const parent = previous?.id ?? null;
  const depth = (previous?.block.depth ?? -1)+1;
  const data = Buffer.from(JSON.stringify(record));
  const base = depth%16 ? previous.data : Buffer.alloc(0);
  let start=0,end=0;
  const n = Math.min(base.length,data.length);
  while (start<n && data[start]===base[start]) start++;
  while (end<n-start && data[data.length-end-1]===base[base.length-end-1]) end++;
  const header = Buffer.alloc(8);
  header.writeUInt32BE(start);
  header.writeUInt32BE(end,4);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm",bytes(key.secret),iv);
  const packed = deflateRawSync(Buffer.concat([header,data.subarray(start,data.length-end)]));
  const body = Buffer.concat([iv,cipher.update(packed),cipher.final(),cipher.getAuthTag()]).toString("base64");
  const fields = {format:"cell-chain-1",parent,depth,body};
  const signature = sign(null,Buffer.from(JSON.stringify(fields)),key.privateKey).toString("base64");
  const block = {...fields,signature};
  const raw = JSON.stringify(block);
  if (raw.length>limit) throw Error("Blocco troppo grande");
  return {id:digest(raw),block,data,raw,record};
}

function checked(raw,id,publicKey) {
  if (!valid(id) || digest(raw)!==id) throw Error("Impronta del blocco non valida");
  const {format,parent,depth,body,signature} = JSON.parse(raw);
  const fields = {format,parent,depth,body};
  if (format!=="cell-chain-1" || !Number.isSafeInteger(depth) || depth<0 ||
    !(depth===0 ? parent===null : valid(parent)) || typeof body!=="string" ||
    JSON.stringify({...fields,signature})!==raw ||
    !verify(null,Buffer.from(JSON.stringify(fields)),publicKey,bytes(signature)))
    throw Error("Firma o formato del blocco non valido");
  return {...fields,signature};
}

export class Archive {
  constructor(dir,publicKey) {
    this.dir=dir;
    this.publicKey=publicKey;
    fs.mkdirSync(dir,{recursive:true});
    this.parents=new Map();
    for (const id of fs.readdirSync(dir).filter(valid)) {
      const {parent,depth}=this.get(id).block;
      this.parents.set(id,{parent,depth});
    }
    for (const block of this.parents.values()) this.checkParent(block);
  }
  checkParent({parent,depth}) {
    if (parent && this.parents.get(parent)?.depth!==depth-1) throw Error("Catena incompleta");
  }
  get(id) {
    if (!valid(id)) throw Error("Identificativo non valido");
    const raw=fs.readFileSync(path.join(this.dir,id),"utf8");
    return {raw,block:checked(raw,id,this.publicKey),id};
  }
  put(id,raw) {
    const {parent,depth}=checked(raw,id,this.publicKey);
    this.checkParent({parent,depth});
    if (this.parents.has(id)) return;
    const dest=path.join(this.dir,id);
    const tmp=dest+"."+randomBytes(8).toString("hex");
    fs.writeFileSync(tmp,raw,{mode:0o600,flag:"wx",flush:true});
    fs.renameSync(tmp,dest);
    this.parents.set(id,{parent,depth});
  }
  heads() {
    const heads=new Set(this.parents.keys());
    for (const {parent} of this.parents.values()) heads.delete(parent);
    return [...heads].sort();
  }
  read(id,key) {
    const entry=this.get(id);
    const {body,depth,parent}=entry.block;
    const payload=bytes(body);
    const cipher=createDecipheriv("aes-256-gcm",bytes(key.secret),payload.subarray(0,12));
    cipher.setAuthTag(payload.subarray(-16));
    const delta=inflateRawSync(Buffer.concat([cipher.update(payload.subarray(12,-16)),cipher.final()]),
      {maxOutputLength:512*1024*1024});
    const base=depth%16 ? this.read(parent,key).data : Buffer.alloc(0);
    const a=delta.readUInt32BE(), b=delta.readUInt32BE(4);
    if (a+b>base.length) throw Error("Delta non valido");
    const data=Buffer.concat([base.subarray(0,a),delta.subarray(8),base.subarray(base.length-b)]);
    return {...entry,data,record:JSON.parse(data)};
  }
}

async function bodyOf(stream) {
  const chunks=[];
  let size=0;
  for await (const chunk of stream) {
    if ((size+=chunk.length)>limit) throw Error("Limite blocco superato");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function nodeServer(store,secure=false) {
  const handler=async(req,res)=>{
    try {
      const id=req.url.slice(1);
      if (req.method==="GET" && id==="index") return res.end(JSON.stringify([...store.parents.keys()]));
      if (req.method==="GET" && store.parents.has(id)) return res.end(store.get(id).raw);
      if (req.method==="POST" && valid(id)) {
        store.put(id,await bodyOf(req));
        return res.end(id);
      }
      res.writeHead(404).end();
    } catch { res.writeHead(400).end(); }
  };
  return secure ? https.createServer({...bridgeCredentials(),minVersion:"TLSv1.3",requestCert:true,rejectUnauthorized:true},handler)
    : http.createServer(handler);
}

function request(url,id,raw) {
  const endpoint=new URL("/"+id,url);
  const secure=endpoint.protocol==="https:";
  if (!secure && (endpoint.protocol!=="http:" || endpoint.hostname!=="127.0.0.1"))
    throw Error("Per un nodo esterno serve HTTPS con mTLS");
  return new Promise((resolve,reject)=>{
    const req=(secure?https:http).request(endpoint,{
      ...secure?{...bridgeCredentials(),minVersion:"TLSv1.3"}:{},
      method:raw?"POST":"GET",signal:AbortSignal.timeout(4000)
    },res=>{
      if (res.statusCode!==200) {res.resume();reject(Error("Blocco rifiutato"));return;}
      bodyOf(res).then(resolve,reject);
    });
    req.on("error",reject);
    req.end(raw);
  });
}

// Each node and each Machine can relay signed blocks, including competing tips.
export async function sync(store,url) {
  const ids=JSON.parse(await request(url,"index"));
  if (!Array.isArray(ids) || !ids.every(valid)) throw Error("Indice non valido");
  const remote=new Set(ids);
  const pending=[];
  for (const id of remote) if (!store.parents.has(id)) {
    const raw=await request(url,id);
    pending.push({id,raw,depth:checked(raw,id,store.publicKey).depth});
  }
  for (const {id,raw} of pending.sort((a,b)=>a.depth-b.depth)) store.put(id,raw);
  const ordered=[...store.parents].sort((a,b)=>a[1].depth-b[1].depth);
  for (const [id] of ordered) if (!remote.has(id)) await request(url,id,store.get(id).raw);
}
