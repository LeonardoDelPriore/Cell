import {readFileSync,writeFileSync} from "node:fs";
import {compileSource} from "../src/cellc/compile.mjs";
import {createCell,connect,openThreads} from "../src/cellc/cell.mjs";
import {prepareExecution} from "../src/cellc/run.mjs";
import {genomeOf} from "../src/cellc/genome.mjs";
import {encodeValue,decodeValue} from "../src/cellc/cell1.mjs";
import {Bridge} from "../src/cellc/bridge.mjs";

// Separate compilation from delivery. Only the CELL/1 value crosses the Bridge.
const [mode,file,source,root]=process.argv.slice(2);
if (mode==="pack") {
  const records=compileSource(readFileSync(source,"utf8"));
  const cells=openThreads(connect(records.map(createCell),records.entry,records.routes));
  const {machine}=prepareExecution({cells});
  const cell=machine.names.get(root);
  if (!cell) throw new Error("Radice assente: "+root);
  writeFileSync(file,encodeValue(genomeOf(cell,true)));
} else if (mode==="send") {
  const packet=decodeValue(readFileSync(file));
  if (packet?.type!=="cell1-wire" || packet.domain!==6) throw new Error("Atteso CELL_CODE");
  const bridge=new Bridge();
  try {
    await bridge.connectNative(source,{port:Number(root)});
    for (const value of await bridge.exchange(source,packet)) console.log(value);
  } finally { await bridge.close(); }
} else throw new Error("pack PACKET FILE.cell ROOT | send PACKET MACHINE PORT");
