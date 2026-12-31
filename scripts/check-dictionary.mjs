// Run from the repository root. Tests representation, not behavioural parity.
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell} from "../src/cellc/cell.mjs";
import {genomeOf} from "../src/cellc/genome.mjs";
import {encodeValue,decodeValue,executableCode} from "../src/cellc/cell1.mjs";
import {readDictionary,writeDictionary,ordinal} from "../src/cellc/dictionary.mjs";
import {arities} from "../src/cellc/operands.mjs";

const seen=new Set(), archive=process.argv[2];
let sources=0,cells=0,files=0;
function inspect(node){
  assert.notEqual(node.domain,40,"opaque JSON in Genome");
  if(node.domain===13) seen.add(ordinal(node.pairs[0][0]));
  for(const [k,v] of node.pairs??[]){inspect(k);inspect(v);}
  if(node.anomaly) inspect(node.anomaly);
}
function roundtrip(bytes, file){
  const tree=readDictionary(bytes,{file});
  assert.equal(tree.domain,file?10:6);
  inspect(tree);
  assert.ok(writeDictionary(tree,{file}).equals(bytes),"non-identical CELL/1 roundtrip");
}
for(const dir of ["examples","native/examples"]){
  for(const name of readdirSync(dir).filter(n=>n.endsWith(".cell"))){
    const records=compileSource(readFileSync(join(dir,name),"utf8"));
    const bindings=new Map(records.map((r,i)=>[r.name,i+1]));
    const names=new Map(records.map((r,i)=>[i+1,r.name]));
    sources++;
    for(const record of records){
      const cell=createCell(record);
      if(cell.ordinatore) continue;
      try{
        const bytes=encodeValue({...genomeOf(cell,true),bindings});
        roundtrip(bytes,false);
        const copy=executableCode(decodeValue(bytes),names).genome.members[0];
        assert.ok(copy.opcode);
        for(const row of cell.areas.Dream.filter(r=>r.asset))
          assert.deepEqual(copy.dream.find(r=>r.input===row.input)?.output,row.output);
        cells++;
      }catch(error){throw new Error(name+" / "+cell.name,{cause:error});}
    }
  }
  if(archive){
    const path=join(archive,dir);
    for(const name of readdirSync(path).filter(n=>n.endsWith(".cellg"))){
      roundtrip(readFileSync(join(path,name)),true);
      files++;
    }
  }
}
console.log({sources,cells,files,primitiveIds:seen.size,
  absentFromExamples:arities.map(([id])=>id).filter(id=>!seen.has(id))});
