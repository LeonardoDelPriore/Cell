// Extract transition data only. Do not execute Tcl or convert any timestamps.
import {readFileSync,readdirSync,statSync,writeFileSync} from "node:fs";
import {join} from "node:path";

const root = process.argv[2];
if (!root) throw Error("Usage: node scripts/import-tzdata.mjs <tcl8.6/tzdata>");
const zones = new Map(), aliases = new Map();
for (const file of readdirSync(root,{recursive:true}).sort()) {
  const path = join(root,file);
  if (!statSync(path).isFile()) continue;
  const text = readFileSync(path,"utf8");
  const name = file.replaceAll("\\","/");
  const alias = /\$TZData\(:([^)]+)\)/.exec(text);
  if (alias) {
    aliases.set(name,alias[1]);
    continue;
  }
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim().startsWith("{")) continue;
    const match = /^\s*\{(-?\d+) (-?\d+) ([01]) (\S+)\}\s*$/.exec(line);
    if (!match) throw Error(file+" invalid row "+line);
    const [,at,offset,summer,label] = match;
    if (rows.length && BigInt(at) < BigInt(rows.at(-1)[0])) throw Error(file+" unordered");
    rows.push([at,Number(offset),Number(summer),label]);
  }
  if (!rows.length) throw Error(file+" has no transitions");
  zones.set(name,rows);
}
for (const [name,alias] of aliases) {
  const seen = new Set([name]);
  let key = alias;
  while (aliases.has(key) && !seen.has(key)) {
    seen.add(key);
    key = aliases.get(key);
  }
  if (!zones.has(key)) throw Error("Unresolved alias "+name);
  aliases.set(name,key);
}
const dictionary = entries => "{\n"+Array.from(entries,([k,v]) =>
  JSON.stringify(k)+":"+JSON.stringify(v)).join(",\n")+"\n}";
writeFileSync(new URL("../library/tzdata.json",import.meta.url),
  '{"aliases":'+dictionary(aliases)+',"rows":'+dictionary(zones)+'}\n');
console.log(zones.size,"zones,",aliases.size,"aliases");
