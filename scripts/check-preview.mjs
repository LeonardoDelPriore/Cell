import {MACHINE_VERSION} from "../src/cellc/version.mjs";
// Verify an installed native tree without access to project-relative paths.
import {execFileSync} from "node:child_process";
import {mkdtempSync,cpSync,readdirSync,rmSync,statSync,writeFileSync,mkdirSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import assert from "node:assert/strict";

if (!process.argv[2]) throw Error("Usage: node scripts/check-preview.mjs STAGING_DIRECTORY");
const root=mkdtempSync(join(tmpdir(),"cell-preview-"));
try {
  const pkg=join(root,"Cell package"),cwd=join(root,"my project");
  cpSync(resolve(process.argv[2]),pkg,{recursive:true});
  mkdirSync(cwd);
  const cli=join(pkg,process.platform==="win32"?"cell04.exe":"cell04");
  const env={...process.env};
  delete env.CELL_NETWORK_FITNESS;
  const run=(...args)=>execFileSync(cli,args,{cwd,env,stdio:"pipe",encoding:"utf8",timeout:20000,windowsHide:true}).trim().split(/\r?\n/);
  for (const file of ["README.md","LICENSE","LICENSE-imath.txt","logo.svg"])
    assert.ok(statSync(join(pkg,file)).size>0,file);
  assert.deepEqual(run("--version"),["Cell "+MACHINE_VERSION+" (C17, CELL/1)"]);
  assert.ok(run("--help").some(line=>line.includes("compile FILE.cell")));
  const list=dir=>readdirSync(dir).filter(f=>f.endsWith(".cell"));
  const examples=list(join(pkg,"examples"));
  const expected=["examples","native/examples"].flatMap(dir=>list(new URL("../"+dir+"/",import.meta.url)));
  assert.deepEqual(examples.sort(),expected.sort(),"Incomplete native package");
  for (const file of examples) run("compile",join(pkg,"examples",file),file+"g");
  assert.deepEqual(run("run","condivisa.cellg"),["42"]);
  assert.deepEqual(run("events","hello-cell.cellg","--keyboard","xy\b"),["Hello","Hellox","Helloxy","Hellox"]);
  assert.deepEqual(run("events","repliche.cellg","--keyboard","a+bcde").length,6);
  const source=join(cwd,"my code.cell");
  writeFileSync(source,"[Calc](1..n) = (4),(+)\n= [Calc] = [Printer]\n");
  run("compile",source,"default.cellg");
  assert.deepEqual(run("run","default.cellg"),["PRINTER 4"]);
  const custom=join(root,"custom");
  mkdirSync(join(custom,"library"),{recursive:true});
  const override=n=>"[+]({Kernel: INPUT; OUTPUT = "+n+"; SLEEP;})";
  writeFileSync(join(custom,"library","system.cell"),override(73));
  cpSync(join(pkg,"devices"),join(custom,"devices"),{recursive:true});
  run("compile",source,"custom.cellg",custom);
  assert.deepEqual(run("run","custom.cellg"),["PRINTER 73"]);
  writeFileSync(join(cwd,"+.cell"),override(99));
  run("compile",source,"local.cellg");
  assert.deepEqual(run("run","local.cellg"),["PRINTER 99"]);
  const original=readFileSync(source);
  const refused=error=>error.status===1 && /Refusing to overwrite/.test(error.stderr);
  assert.throws(()=>run("compile",source,source),refused);
  assert.deepEqual(readFileSync(source),original);
  assert.throws(()=>run("run","local.cellg","local.cellg"),refused);
  assert.deepEqual(run("run","local.cellg"),["PRINTER 99"]);
  writeFileSync(join(cwd,"default.cellg.tmp.0"),"occupied");
  run("compile",source,"default.cellg");
  assert.equal(readFileSync(join(cwd,"default.cellg.tmp.0"),"utf8"),"occupied");
  const saved=readFileSync(join(cwd,"default.cellg"));
  for(let i=1;i<32;i++) writeFileSync(join(cwd,"default.cellg.tmp."+i),"occupied");
  assert.throws(()=>run("compile",join(pkg,"examples","condivisa.cell"),"default.cellg"),
    error=>error.status===1 && /Cannot save/.test(error.stderr));
  assert.deepEqual(readFileSync(join(cwd,"default.cellg")),saved);
  assert.deepEqual(run("run","default.cellg","test.snapshot"),["PRINTER 99"]);
  assert.throws(()=>run("compile",source,"test.snapshot"),refused);
  run("resume","test.snapshot","test.snapshot");
  env.CELL_NETWORK_FITNESS="1";
  assert.deepEqual(run("events","fitness-live.cellg","--input","1","--input","2","--input","3"),["11","12","13"]);
  console.log(run("--version").join(" "),examples.length,"bundled examples OK");
} finally {
  rmSync(root,{recursive:true,force:true});
}
