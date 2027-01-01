// Private restart data for the Machine. Never decoded from a Cell stimulus.
import fs from "node:fs";
import path from "node:path";
import {serialize,deserialize} from "node:v8";
import {randomUUID} from "node:crypto";

function syncDir(file) {
  if (process.platform==="win32") return;
  const dir=fs.openSync(path.dirname(file),"r");
  try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
}
export function readRecord(file) {
  if (!file) return;
  try {
    const {format,data}=deserialize(fs.readFileSync(file));
    if (format!=="cell-fitness-1" || !data) throw Error("Registro Fitness incompatibile");
    return data;
  } catch (e) { if (e.code!=="ENOENT") throw e; }
}
export function writeRecord(file,data) {
  const temp=file+"."+randomUUID()+".tmp";
  const bytes=serialize({format:"cell-fitness-1",data});
  const fd=fs.openSync(temp,"wx",0o600);
  try {
    try { fs.writeFileSync(fd,bytes); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    fs.renameSync(temp,file);
    syncDir(file);
  } finally { fs.rmSync(temp,{force:true}); }
}
export function forgetRecord(file) {
  if (file) { fs.rmSync(file,{force:true}); syncDir(file); }
}
