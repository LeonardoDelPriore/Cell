import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import { createHash, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";

export const hash=s=>createHash("sha256").update(s).digest("hex");
export const json=file=>JSON.parse(fs.readFileSync(file,"utf8"));
export function createIdentity(file) {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const {publicKey,privateKey}=generateKeyPairSync("ed25519");
  const key=publicKey.export({format:"pem",type:"spki"});
  const secret=privateKey.export({format:"pem",type:"pkcs8"});
  const token=randomBytes(32).toString("hex");
  fs.writeFileSync(file,JSON.stringify({key,secret,token}),{flag:"wx",mode:0o600});
  fs.writeFileSync(file+".admin",JSON.stringify({token}),{flag:"wx",mode:0o600});
  fs.writeFileSync(file+".pub",key,{flag:"wx"});
}
export function signed(identity,data) {
  const payload=JSON.stringify(data);
  return {key:identity.key,payload,signature:sign(null,Buffer.from(payload),identity.secret).toString("base64")};
}
export function checked(envelope,key,type,age=30000) {
  const {payload,signature}=envelope;
  if (envelope.key!==key || !verify(null,Buffer.from(payload),key,Buffer.from(signature,"base64")))
    throw Error("Firma Monitor non valida");
  const data=JSON.parse(payload);
  if (data.type!==type || !Number.isSafeInteger(data.time) || data.time>Date.now()+5000 || Date.now()-data.time>age)
    throw Error("Messaggio scaduto o non valido");
  return data;
}
export async function readBody(stream) {
  let text="";
  stream.setEncoding("utf8");
  for await (const chunk of stream) {
    text+=chunk;
    if (text.length>65536) throw Error("Richiesta troppo grande");
  }
  return JSON.parse(text);
}
export function call(base,route,data,token,timeout=4000) {
  const url=new URL(route,base);
  const secure=url.protocol==="https:";
  if (url.username || url.password || (!secure && (url.protocol!=="http:" || url.hostname!=="127.0.0.1")))
    throw Error("Il Monitor remoto richiede HTTPS");
  return new Promise((resolve,reject)=>{
    const req=(secure?https:http).request(url,{
      method:data?"POST":"GET",signal:AbortSignal.timeout(timeout),
      headers:{"Content-Type":"application/json",...token?{authorization:"Bearer "+token}:{}}
    },async res=>{
      try {
        if (res.statusCode!==200) {
          res.resume();
          throw Error("Monitor HTTP "+res.statusCode);
        }
        const reply=await readBody(res);
        if (reply.error) throw Error(reply.error);
        resolve(reply);
      } catch (error) { reject(error); }
    });
    req.on("error",reject);
    req.end(data && JSON.stringify(data));
  });
}
const MiB=1024**2;
export function resources(dir) {
  const disk=fs.statfsSync(dir);
  const total=os.cpus().reduce(([idle,time],c)=>[idle+c.times.idle,time+Object.values(c.times).reduce((a,b)=>a+b,0)],[0,0]);
  const [idle,time]=resources.previous ?? [0,0];
  resources.previous=total;
  if (time!==total[1]) resources.load=Math.round(100*(1-(total[0]-idle)/(total[1]-time)));
  return {freeMB:Math.floor(os.freemem()/MiB),diskMB:Math.floor(disk.bavail*disk.bsize/MiB),
    cores:os.availableParallelism(),cpu:resources.load ?? 100};
}
export function permit(policy,usage,count,limits,manual=false) {
  if (!manual && policy.mode==="MANUAL") return "Richiesta conferma manuale";
  if (count>=limits.max || usage.freeMB<limits.freeMB || usage.diskMB<limits.diskMB ||
      usage.cores<limits.cores || usage.cpu>limits.cpu) return "Risorse locali insufficienti";
  if (policy.mode==="CONDITIONAL" && (count>=policy.max || usage.freeMB<policy.freeMB ||
      usage.diskMB<policy.diskMB || usage.cpu>policy.cpu || usage.cores<policy.cores)) return "Vincoli di recupero";
  return null;
}
export function validatePolicy(p) {
  if (!["MANUAL","AUTOMATIC","CONDITIONAL"].includes(p.mode)) throw Error("Politica sconosciuta");
  const result={mode:p.mode};
  for (const field of ["freeMB","diskMB","cores","cpu","max"]) {
    if (!Number.isSafeInteger(p[field]) || p[field]<(field==="max" || field==="cores"?1:0) ||
        p[field]>(field==="cpu"?100:1e9)) throw Error("Valore non valido per "+field);
    result[field]=p[field];
  }
  return result;
}
