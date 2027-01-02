// Compare trusted CLI builds on the same sources and resume a beta.4 snapshot.
// Run from the repository root. No user Genome or checkpoint is modified.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {MACHINE_VERSION} from "../src/cellc/version.mjs";

if (process.argv.length!==4) throw Error("Usage: node scripts/check-upgrade.mjs BETA4_CLI CURRENT_CLI");
const [before,after]=process.argv.slice(2).map(file=>resolve(file));
const run=(cli,...args)=>execFileSync(cli,args,{
  encoding:"utf8",stdio:"pipe",windowsHide:true,timeout:30000
}).replaceAll("\r\n","\n");
assert.equal(run(before,"--version").trim(),"Cell 0.4.0-beta.4 (C17, CELL/1)");
assert.equal(run(after,"--version").trim(),"Cell "+MACHINE_VERSION+" (C17, CELL/1)");
const dir=mkdtempSync(join(tmpdir(),"cell-upgrade-"));
try {
  let total=0;
  const previous=join(dir,"previous.cellg"),current=join(dir,"current.cellg");
  const expected=JSON.parse(readFileSync("tests/fixtures/core-0.3.json","utf8"));
  for (const folder of ["examples","native/examples"]) {
    for (const name of readdirSync(folder).filter(n=>n.endsWith(".cell"))) {
      const file=join(folder,name);
      run(before,"compile",file,previous,".");
      run(after,"compile",file,current,".");
      assert.ok(readFileSync(previous).equals(readFileSync(current)),file+" changed CELL/1 encoding");
      total++;
      if(folder!=="examples" || !["contatore-autonomo.cell","trasferisci-fifo.cell","innesto-dinamico.cell"].includes(name)) continue;
      const snapshot=join(dir,name+".snapshot");
      const values=name==="contatore-autonomo.cell"?["1","2","3","4","5"]:expected[name.slice(0,-5)];
      const full=values.map(value=>value+"\n").join("");
      assert.equal(run(after,"run",previous),full,file+" previous Genome");
      for(const rounds of ["1","4","8"]) {
        const first=run(before,"run",previous,snapshot,rounds);
        const original=readFileSync(snapshot);
        const rest=run(after,"resume",snapshot);
        assert.equal(first+rest,full,file+" after "+rounds+" rounds");
        assert.deepEqual(readFileSync(snapshot),original,file+" modified checkpoint");
      }
      console.log("OK resume",name);
    }
  }
  console.log(total,"identical CELL/1 Genomes");
} finally { rmSync(dir,{recursive:true,force:true}); }
