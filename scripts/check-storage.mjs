// Exercise the real CLI and Cell libraries. JSON.parse is only the test oracle.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,writeFileSync,existsSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";

const cli=resolve(process.argv[2]);
const dir=mkdtempSync(join(tmpdir(),"cell-storage-"));
const file=name=>join(dir,name);
const call=(exe,args,ok=true)=>{
  const p=spawnSync(exe,args,{encoding:"utf8",timeout:60000,windowsHide:true});
  if (p.error) throw p.error;
  assert.equal(p.status,ok?0:1,p.stderr);
};
const fixture="examples/json-storage.json";
const original=JSON.parse(readFileSync(fixture,"utf8"));
const input=file("data.txt"), bad=file("bad.txt");
writeFileSync(input,'{"items":[1,2]}');
writeFileSync(bad,'{"items":[1,]}');
const edit=file("edit.cell");
writeFileSync(edit,`[StorageRead] = [JsonDecode]
[Edit]({Kernel:
  IF AVAILABLE(INPUT) == 0 : SLEEP;
  DREAM[doc] = INPUT;
  DREAM[field] = 'items';
  DREAM[doc][DREAM[field]][0] = 42;
  OUTPUT = DREAM[doc];
  SLEEP;
})
[JsonDecode] = [Edit]
[Edit] = [JsonEncode]
[JsonEncode] = [StorageWrite]`);
try {
  for (const engine of ["C","Node"]) {
    const run=(source,from,to,ok=true)=>{
      if (engine==="C") {
        const genome=file("module.cellg");
        call(cli,["compile",source,genome,"."]);
        call(cli,["storage",genome,from,to],ok);
      } else call(process.execPath,["src/cellc/cli.mjs","storage",source,from,to],ok);
    };
    const output=file(engine+".json"), changed=file(engine+"-edit.json");
    run("examples/json-storage.cell",fixture,output);
    assert.deepEqual(JSON.parse(readFileSync(output,"utf8")),original);
    run(edit,input,changed);
    assert.deepEqual(JSON.parse(readFileSync(changed,"utf8")),{items:[42,2]});
    run("examples/json-storage.cell",bad,file(engine+"-bad.json"),false);
    assert.ok(!existsSync(file(engine+"-bad.json")));
    run("examples/json-storage.cell",input,changed,false);
    assert.deepEqual(JSON.parse(readFileSync(changed,"utf8")),{items:[42,2]});
    console.log(engine,"UTF-8, nested Dream, edit, invalid input and exclusive output OK");
  }
  console.log("CHECKED","examples/json-storage.cell");
} finally { rmSync(dir,{recursive:true,force:true}); }
