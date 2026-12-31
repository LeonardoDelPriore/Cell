import test from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {Bridge} from "../src/cellc/bridge.mjs";
import {serveProgram} from "../src/cellc/native-bridge.mjs";
import {executableCode,decodeValue,encodeValue} from "../src/cellc/cell1.mjs";
import {nativeServer} from "../src/cellc/native-link.mjs";

test("CELL/1 preserves domains, integer precision, typed keys, stacks and nested structures",()=>{
  assert.deepEqual([...encodeValue({type:"cell-number",domain:"BYTE",value:"42"})],[2,0,1,42]);
  const values=[null,"42","18446744073709551616","-35","0.25",
    {type:"cell-number",domain:"RATIONAL",value:"5/7"},
    {type:"cell-number",domain:"COMPLEX",real:"2",imag:"-3",value:"2-3i"},
    {type:"cell-number",domain:"BOOL",value:"TRUE"},
    {type:"cell-number",domain:"CHAR",value:"Z"},
    {type:"cell-number",domain:null,value:"1",anomaly:{1:{code:"DIVISION_BY_ZERO",left:"1",right:"0"}}},
    {1:"30","BYTE(1)":"44","INT(1)":"12",NULL:"9",branch:{2:null}},
    {type:"cell-code",code:"OUTPUT = 42; SLEEP;"}];
  assert.deepEqual(decodeValue(encodeValue(values,true),true).map(executableCode),values);
});
test("CELL/1 rejects truncation, noncanonical headers, excess bytes and invalid stacks",()=>{
  const value=encodeValue({branch:{"1":"7"}});
  for (let i=0;i<value.length;i++) assert.throws(()=>decodeValue(value.subarray(0,i)));
  for (const raw of [[0,0,1,1],[128,0,0,0],[1,0,1,2,0],[1,2,1,1,4,1,0],[19,0,1,2]])
    assert.throws(()=>decodeValue(Buffer.from(raw)));
});
test("CEL/3 runs a persistent Cell Kernel and checks peer identity",async t=>{
  const server=serveProgram("[S]({Dream: 0 = 0;}{Kernel: ADD DREAM[0], INPUT; OUTPUT = DREAM[0]; SLEEP;})",
    {entry:"S",machine:"Test"});
  const bridge=new Bridge();
  t.after(async()=>{ await bridge.close();server.close(); });
  await once(server,"listening");
  const peer={port:server.address().port};
  await assert.rejects(bridge.connectNative("Mismatch",peer),/inattesa/);
  await bridge.connectNative("Test",peer);
  assert.deepEqual(await Promise.all(["10","12","20"].map(x=>bridge.exchange("Test",x))),[["10"],["22"],["42"]]);
  assert.throws(()=>nativeServer({host:"0.0.0.0"},()=>[]),/mTLS/);
});
