import {MACHINE_VERSION} from "../src/cellc/version.mjs";
// Verify an installed native tree without access to project-relative paths.
import {execFileSync} from "node:child_process";
import {mkdtempSync,cpSync,readdirSync,rmSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import assert from "node:assert/strict";

if (!process.argv[2]) throw Error("Usage: node scripts/check-preview.mjs STAGING_DIRECTORY");
const root=mkdtempSync(join(tmpdir(),"cell-preview-"));
try {
  const cwd=join(root,"package");
  cpSync(resolve(process.argv[2]),cwd,{recursive:true});
  const cli=join(cwd,process.platform==="win32"?"cell04.exe":"cell04");
  const env={...process.env};
  delete env.CELL_NETWORK_FITNESS;
  const run=(...args)=>execFileSync(cli,args,{cwd,env,encoding:"utf8",timeout:20000,windowsHide:true}).trim().split(/\r?\n/);
  for (const file of ["README.md","LICENSE","LICENSE-imath.txt","logo.svg"])
    assert.ok(statSync(join(cwd,file)).size>0,file);
  assert.deepEqual(run("--version"),["Cell "+MACHINE_VERSION+" (C17, CELL/1)"]);
  const examples=readdirSync(join(cwd,"examples")).filter(f=>f.endsWith(".cell"));
  for (const file of examples) run("compile",join("examples",file),file+"g",".");
  assert.deepEqual(run("run","condivisa.cellg"),["42"]);
  env.CELL_NETWORK_FITNESS="1";
  assert.deepEqual(run("events","fitness-live.cellg","--input","1","--input","2","--input","3"),["11","12","13"]);
  console.log(run("--version").join(" "),examples.length,"bundled examples OK");
} finally {
  rmSync(root,{recursive:true,force:true});
}
