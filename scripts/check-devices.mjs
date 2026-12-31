import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {runProgram} from "../src/cellc/run.mjs";

const cli=resolve(process.argv[2]);
const temp=mkdtempSync(join(tmpdir(),"cell-device-"));
const run=(...args)=>execFileSync(cli,args,{windowsHide:true,timeout:15000,encoding:"utf8"});
const flags={KEYBOARD:"--keyboard",MOUSE:"--mouse",NATURAL:"--input"};
try {
  for (const [name,inputs,expected] of [
    ["ricollega",[],["PRINTER 17","PRINTER 23"]],
    ["stream",[],["STREAM",5,"P","i","Pippo","STREAM",5,"T","i","Tippo","STREAM",2,"è","🌍","è🌍"].map(n=>"PRINTER "+n)],
    ["for-gruppi",[],[7,6,5,1,3,4,2].map(n=>"PRINTER "+n)],
    ["for-classifica",[],[2,3,4,1].map(n=>"PRINTER "+n)],
    ["for-centro-fifo",[],[2,-1,-2,1,3,5].map(n=>"PRINTER "+n)],
    ["for-componenti",[],[2,3,1,3,2,1].map(n=>"PRINTER "+n)],
    ["fifo-dream",[],[1,2,2,10,99,1].map(n=>"PRINTER "+n)],
    ["fifo-locale",[],[2,10,10,20,10,30,20,40].map(n=>"PRINTER "+n)],
    ["for-fotografia",[],[2,50,2,3].map(n=>"PRINTER "+n)],
    ["chiavi-uscita",[],["PRINTER 3","PRINTER 2","PRINTER 20","PRINTER 30"]],
    ["chiavi-ingresso",[],["PRINTER 1","PRINTER 1","PRINTER 1","PRINTER 42","PRINTER 0"]],
    ["eventi",[["KEYBOARD","AAB"],["MOUSE","10,20"]],["A","A","B","PRINTER 10,20"]],
    ["audio",[["NATURAL","440"],["NATURAL","220"]],["AUDIO 440","PRINTER 440","AUDIO 220","PRINTER 220"]],
    ["led",[["NATURAL","0"],["NATURAL","20"]],["LED 0","LED 20"]]
  ]) {
    const source="native/examples/"+(inputs.length?"device-":"")+name+".cell";
    const binary=join(temp,name+".cellg");
    run("compile",source,binary,".");
    if (inputs.length) assert.equal(run("run",binary),"");
    const result=inputs.length ? run("events",binary,...inputs.flatMap(([k,v])=>[flags[k],v])) : run("run",binary);
    assert.deepEqual(result.trimEnd().split(/\r?\n/),expected,name);
    const outputs=[];
    const output=(cell,line,value)=>outputs.push(cell.device==="VIDEO"?value.text:cell.device+" "+value);
    const events=inputs.map(([type,value])=>({type,value}));
    await runProgram(readFileSync(source,"utf8"),join(temp,name),undefined,{events,output});
    assert.deepEqual(outputs,expected,name);
    console.log("OK "+(inputs.length?"device-":"")+name);
  }
  // Exercise the same rules without depending on the example labels, the
  // chosen receiver, or a built-in meaning for the collector's name.
  const hello=readFileSync("examples/hello-cell.cell","utf8");
  const variants=[
    ["[Testo]({Kernel: DREAM[nome] = 'Pippo'; OUTPUT = DREAM[nome]; SLEEP;})\n= [Testo] = [VIDEO-TEXT]","",["Pippo"]],
    ["[Dati]({Kernel: DREAM[1] = 'a;b'; OUTPUT = DREAM[1][2]; OUTPUT = DREAM[1]; SLEEP;})\n= [Dati] = [Printer]","",["PRINTER ;","PRINTER a;b"]],
    [hello,"xlx\b\b\b\b\b\b\b\b\bx",["Hello","Hellox","Helloxl","Helloxlx","Helloxl","Hellox","Hello","Hell","Hel","He","H","","x"]],
    [hello.replaceAll("HELLO","Parola").replaceAll("FilterChar","Accetta").replaceAll("DeleteChar","Rimuovi")
      .replace("('Hello')","('abbaa')").replaceAll("[VIDEO-TEXT]","[Printer]").replace(/^\[Printer\]\(1\.\.n\).*$/m,""),
      "b\ba",["PRINTER abbaa","PRINTER abbaab","PRINTER abbaa","PRINTER abbaaa"]],
    ["[Parola](1..n) = ('a'),('b'),('a')\n= [Parola] = [Printer]","",["PRINTER aba"]],
    ["= ('caffè') = [Printer]","",["PRINTER caffè"]],
    ["[Doppio](n-1=n) = (4)(4)(+)\n[+] = [Printer]","",["PRINTER 4","PRINTER 8"]],
    ["[+]({Kernel: READ INPUT v; OUTPUT = @v; SLEEP;})\n[Gruppo](n-1=n) = (1),(2),(+)\n[+] = [Printer]","",["PRINTER 1","PRINTER 2"]],
    ["[Gruppo](n-1=n) = (4),(8),(9),(+)\n[+] = [Printer]","",["PRINTER 4","PRINTER 12","PRINTER 21"]],
    ["[Altra]({Kernel: READ INPUT x; OUTPUT = @x; SLEEP;})\n[Rete](n-1=n) = (5),(8),(Altra)\n[Altra] = [Printer]","",["PRINTER 5","PRINTER 8"]]
  ];
  for (const [i,[text,keys,want]] of variants.entries()) {
    const source=join(temp,"network"+i+".cell"),binary=source+"g";
    writeFileSync(source,text+"\n");
    run("compile",source,binary,".");
    const result=keys ? run("events",binary,"--keyboard",keys) : run("run",binary);
    assert.deepEqual(result.replace(/\r?\n$/,"").split(/\r?\n/),want,"C network "+i);
    const outputs=[];
    await runProgram(text,join(temp,"network"+i),undefined,{
      events:keys?[{type:"KEYBOARD",value:keys}]:[],
      output:(cell,line,value)=>outputs.push(cell.device==="VIDEO"?value.text:cell.device+" "+value)
    });
    assert.deepEqual(outputs,want,"Node network "+i);
  }
  console.log("OK shared symbols, editing and parallel collectors");
  // Independent branches can complete in either order. Compare each FIFO.
  const path="examples/dispositivi.cell",binary=join(temp,"multi.cellg");
  run("compile",path,binary,".");
  const streams=lines=>["VIDEO","PRINTER"].map(device=>lines.filter(line=>
    line.startsWith("PRINTER ")===(device==="PRINTER")));
  const native=run("events",binary,"--keyboard","AB","--mouse","10,20");
  const values=[];
  await runProgram(readFileSync(path,"utf8"),join(temp,"multi"),undefined,{
    events:[{type:"KEYBOARD",value:"AB"},{type:"MOUSE",value:"10,20"}],
    output:(c,line,v)=>values.push(c.device==="VIDEO"?v.text:"PRINTER "+v)
  });
  assert.deepEqual(streams(values),[["A","B","10,20"],["PRINTER A","PRINTER B"]]);
  assert.deepEqual(streams(native.trimEnd().split(/\r?\n/)),streams(values));
  console.log("OK dispositivi");
} finally {
  rmSync(temp,{recursive:true,force:true});
}
