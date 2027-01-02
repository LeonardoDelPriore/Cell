// Report coverage only after all of a suite's assertions have succeeded.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readdirSync} from "node:fs";
import {resolve,relative} from "node:path";

const sources=["examples","native/examples"].flatMap(dir=>readdirSync(dir)
  .filter(name=>name.endsWith(".cell")).map(name=>resolve(dir,name)));
const checked=new Set();
for(const suite of ["check-execution","check-devices","check-sync","check-storage",
  "check-distributed","check-bridge","check-fitness-recovery","compare-native"]) {
  console.log("Running",suite);
  const result=spawnSync(process.execPath,["scripts/"+suite+".mjs",process.argv[2]],{
    encoding:"utf8",stdio:["ignore","pipe","inherit"],windowsHide:true
  });
  process.stdout.write(result.stdout??"");
  if(result.error) throw result.error;
  assert.equal(result.status,0,suite+" failed");
  for(const line of result.stdout.split(/\r?\n/))
    if(line.startsWith("CHECKED ")) checked.add(resolve(line.slice(8)));
}
const missing=sources.filter(file=>!checked.has(file)).map(file=>relative(".",file));
assert.deepEqual(missing,[],"Examples without execution checks: "+missing.join(", "));
assert.equal(checked.size,sources.length,"Unexpected example in coverage report");
console.log("C / Node.js execution checks:",checked.size,"/",sources.length);
