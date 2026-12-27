import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { arithmetic, spelling, numericConstant } from "../src/cellc/numbers.mjs";
import { compileSource, dreamFromBackup, filesFor } from "../src/cellc/compile.mjs";
import { noteDream, releaseFixed } from "../src/cellc/cell.mjs";
import { runProgram } from "../src/cellc/run.mjs";
import { pack, unpack, QueueCodec } from "../src/cellc/packets.mjs";

async function execute(kernel,source="OUTPUT = 10;") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),"cell-domain-"));
  const outputs = [];
  try {
    await runProgram("[A]({Kernel: "+source+" SLEEP;})\n[B]({Kernel: "+kernel+" SLEEP;})\n[T](1..n) = [A][B]",dir,undefined,{
      trace(e) { if (e.kind === "fifo" && e.cell.name === "B") outputs.push(spelling(e.stimulus)); }
    });
    return outputs;
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}

test("domini in FIFO, SIGNAL e Dream, overflow e perdita del vincolo", async () => {
  assert.deepEqual(await execute(
    "DREAM[0] = INPUT; ADD DREAM[0], 1; OUTPUT = DREAM[0]; SUB DREAM[0], BYTE(1); OUTPUT = DREAM[0]; "+
    "ADD DREAM[0], SIGNAL, INT(1000); OUTPUT = DREAM[0]; ADD DREAM[0], 65536; OUTPUT = DREAM[0]; "+
    "OUTPUT = BYTE(DREAM[0]); ADD DREAM[1], 255, 1; OUTPUT = DREAM[1];",
    "OUTPUT = BYTE(255);"),
    ["BYTE(0)","BYTE(255)","1255","66791","BYTE(231)","256"]);
  assert.deepEqual(await execute("ADD DREAM[0], BYTE(250), INT(1000); OUTPUT = DREAM[0]; OUTPUT = BYTE(DREAM[0]);"),["1250","BYTE(226)"]);
});

test("frazioni esatte tra cellule, registri e primitive con etichette",async () => {
  assert.deepEqual(await execute(
    "READ INPUT x; MUL @x, 3; OUTPUT = @x; DIV DREAM[q], @x, 4; NEG DREAM[q]; OUTPUT = DREAM[q]; "+
    "MOD DREAM[r], DREAM[q], 2; OUTPUT = DREAM[r]; OUTPUT = RATIONAL(20,6);",
    "DIV DREAM[0], 10, 3; OUTPUT = DREAM[0];"),["10","-2.5","-0.5","RATIONAL(10,3)"]);
  assert.deepEqual(await execute("DIV DREAM[0], 1, 0; OUTPUT = DREAM[0]; MOD DREAM[0], 0; OUTPUT = DREAM[0];"),["1","1"]);
});

test("ANOMALY conserva entrambi i rami e CLEAR agisce sulla sola copia",async ()=>{
  assert.deepEqual(await execute(
    "DREAM[1] = INPUT; ADD DREAM[1], 5; OUTPUT = DREAM[1]; "+
    "MOD DREAM[2], 7, 0; ADD DREAM[3], DREAM[1], DREAM[2]; "+
    "IF ANOMALY(DREAM[3]) != NULL : OUTPUT = ANOMALY(DREAM[3])[1][code]; "+
    "OUTPUT = ANOMALY(DREAM[3])[2][operation]; "+
    "DREAM[4] = ANOMALY(DREAM[3]); CLEAR ANOMALY(DREAM[3]); "+
    "IF ANOMALY(DREAM[3]) == NULL : OUTPUT = DREAM[3]; "+
    "OUTPUT = DREAM[4][1][operation]; CLEAR ANOMALY(DREAM[1]); "+
    "OUTPUT = ANOMALY(SIGNAL)[1][code]; IF ANOMALY(DREAM[1]) == NULL : OUTPUT = DREAM[1];",
    "DIV DREAM[0], BYTE(10), 0; OUTPUT = DREAM[0];"),
    ["BYTE(15)","DIVISION_BY_ZERO","MOD","BYTE(22)","DIV","DIVISION_BY_ZERO","BYTE(15)"]);
});

test("lo stack conserva ogni DIV ripetuta e la cellula di origine attraverso le FIFO",async ()=>{
  assert.deepEqual(await execute(
    "DREAM[0] = INPUT; ADD DREAM[0], 5; DIV DREAM[0], 0; "+
    "OUTPUT = ANOMALY(DREAM[0])[1][cell]; OUTPUT = ANOMALY(DREAM[0])[1][left]; "+
    "OUTPUT = ANOMALY(DREAM[0])[2][cell]; OUTPUT = ANOMALY(DREAM[0])[2][left]; "+
    "OUTPUT = ANOMALY(DREAM[0])[3][operation]; OUTPUT = ANOMALY(DREAM[0])[3][kernel]; "+
    "IF ANOMALY(DREAM[0])[4] == NULL : OUTPUT = DREAM[0]; "+
    "CLEAR ANOMALY(DREAM[0]); OUTPUT = ANOMALY(SIGNAL)[2][left];",
    "DIV DREAM[0], BYTE(10), 0; DIV DREAM[0], 0; OUTPUT = DREAM[0];"),
    ["B","BYTE(15)","A","BYTE(10)","DIV",1,"BYTE(15)","BYTE(10)"]);
});

test("due percorsi che si ricongiungono condividono solo gli eventi avvenuti prima della biforcazione",()=>{
  const first = arithmetic("DIV","10","0");
  const a = arithmetic("MOD",first,"0");
  const b = arithmetic("MOD",unpack(pack(first)),"0");
  const joined = arithmetic("ADD",a,b);
  assert.deepEqual(Object.values(joined.anomaly).map(frame=>frame.operation),["MOD","MOD","DIV"]);
  assert.deepEqual(joined.anomaly[3],first.anomaly[1]);
  assert.equal(Object.keys(first.anomaly).length,1);
  assert.equal(arithmetic("DIV",joined,"0").anomaly[4].event,first.anomaly[1].event);
});

test("il dominio partecipa alla chiave del Dream, le anomalie no",async ()=>{
  assert.deepEqual(await execute(
    "DREAM[5] = 10; DREAM[BYTE(5)] = 20; DREAM[INT(5)] = 30; DREAM[RATIONAL(10,2)] = 40; "+
    "DIV DREAM[0], BYTE(5), 0; OUTPUT = DREAM[DREAM[0]]; DREAM[DREAM[0]] = 21; "+
    "OUTPUT = DREAM[5]; OUTPUT = DREAM[BYTE(5)]; OUTPUT = DREAM[INT(5)]; OUTPUT = DREAM[RATIONAL(10,2)]; "+
    "DREAM[INPUT] = SIGNAL; OUTPUT = DREAM[10]; DREAM[NULL] = 7; OUTPUT = DREAM[NULL];"),
    ["20","10","21","30","40","10","7"]);
});

test("un backup conserva le cause di anomalia con il dato",()=>{
  const [rec] = compileSource("[A]({Dream: 0 = 5;} {Kernel: OUTPUT = DREAM[0];})");
  rec.dream[0].output = arithmetic("DIV",arithmetic("DIV",numericConstant("BYTE(5)"),"0"),"0");
  assert.deepEqual(dreamFromBackup(filesFor(rec)["A.CBK"]),rec.dream);
});

test("cast, letterali, confronto numerico e precisione",async () => {
  assert.deepEqual(await execute("OUTPUT = INT8(128); OUTPUT = UINT(-1); OUTPUT = BIT(2); OUTPUT = BOOL(1); OUTPUT = CHAR(65); "+
    "ADD DREAM[0], 0xFF, 0b1; OUTPUT = DREAM[0]; IF BYTE(2) == 2 : OUTPUT = 1; "+
    "MUL DREAM[0], DECIMAL(0.1), 3; OUTPUT = DREAM[0]; ADD DREAM[0], BYTE(10), FLOAT(0.5); OUTPUT = DREAM[0];"),
    ["INT8(-128)","UINT(4294967295)","BIT(0)","BOOL(TRUE)","CHAR(65)","256","1","DECIMAL(0.3)","10.5"]);
  assert.equal(arithmetic("MUL","12345678901234567890","10"),"123456789012345678900");
});

test("il Dream distingue il dominio e lo conserva in un backup e nei pacchetti",()=>{
  const [record] = compileSource("[A]({Dream: 0 = BYTE(255); 1 = RATIONAL(10,3);} {Kernel: OUTPUT = DREAM[0];})");
  const rows = dreamFromBackup(filesFor(record)["A.CBK"]);
  assert.deepEqual(rows.map(row=>spelling(row.output)),["BYTE(255)","RATIONAL(10,3)"]);
  const byte = unpack(pack(numericConstant("BYTE(255)")));
  const cell = {areas:{Dream:[]}};
  for (let i=0;i<2;i++) {
    noteDream(cell,byte,arithmetic("ADD",byte,"1"),1);
    noteDream(cell,"255","256",1);
  }
  assert.equal(spelling(releaseFixed(cell,byte)),"BYTE(0)");
  assert.equal(releaseFixed(cell,"255"),"256");
});

test("lo stesso Kernel calcola e riusa risposte distinte per BYTE e interi liberi",async () => {
  const outputs = await execute("ADD DREAM; READ INPUT x; ADD @x, 1; OUTPUT = @x;",
    "OUTPUT = BYTE(255); OUTPUT = 255; OUTPUT = BYTE(255); OUTPUT = 255;");
  assert.deepEqual(outputs,["BYTE(0)","256","BYTE(0)","256"]);
});

test("la FIFO adatta la larghezza senza imporre un dominio",()=>{
  const codec = new QueueCodec();
  for (const [value,width] of [["255",1],["256",2],["-128",1],["-129",2],
    ["65536",4],["9007199254740993",8],["18446744073709551616",undefined]]) {
    const packet = codec.seal(value);
    assert.equal(packet.byteLength,width);
    assert.equal(codec.open(packet),value);
  }
});

test("registri nei cast, divisione intera e arrotondamento esplicito",async ()=>{
  assert.deepEqual(await execute(
    "READ INPUT x; IF BYTE(@x) == 10 : DIV @x, INT(-10), 3; OUTPUT = @x; "+
    "ADD @x, DOUBLE(0.1), 0.2; OUTPUT = @x; OUTPUT = FLOAT(16777217); "+
    "DIV @x, 1, 3; OUTPUT = @x; OUTPUT = DOUBLE(@x);"),
    ["INT(-3)","DOUBLE(0.30000000000000004)","FLOAT(16777216)","1/3","DOUBLE(0.3333333333333333)"]);
  assert.throws(()=>compileSource("[A]({Kernel: OUTPUT = BYTE(@ignoto);})"),/registro sconosciuto/);
});

test("NOT distingue valore libero, dominio binario e logica booleana",async () => {
  const outputs = await execute([
    "NOT DREAM[a], 5", "OUTPUT = DREAM[a]", "NOT DREAM[a]", "OUTPUT = DREAM[a]",
    "NOT DREAM[a], BYTE(5)", "OUTPUT = DREAM[a]", "NOT DREAM[a], BIT(1)", "OUTPUT = DREAM[a]",
    "NOT DREAM[a], TRUE", "OUTPUT = DREAM[a]", "AND DREAM[a], TRUE, FALSE", "OUTPUT = DREAM[a]",
    "OR DREAM[a], TRUE", "OUTPUT = DREAM[a]", "XOR DREAM[a], TRUE", "OUTPUT = DREAM[a]"
  ].join("; ")+";");
  assert.deepEqual(outputs,["-5","5","BYTE(250)","BIT(0)","BOOL(FALSE)","BOOL(FALSE)","BOOL(TRUE)","BOOL(FALSE)"]);
});

test("operazioni binarie, spostamenti e rotazioni rispettano i bit dichiarati",async () => {
  assert.deepEqual(await execute(
    "AND DREAM[0], 12, 10; OUTPUT = DREAM[0]; OR DREAM[0], 3; OUTPUT = DREAM[0]; "+
    "XOR DREAM[0], 5; OUTPUT = DREAM[0]; SHL DREAM[0], 1, 64; OUTPUT = DREAM[0]; "+
    "SHR DREAM[0], INT8(-8), 1; OUTPUT = DREAM[0]; ROL DREAM[0], BYTE(129), 1; OUTPUT = DREAM[0]; "+
    "ROR DREAM[0], 9; OUTPUT = DREAM[0];"),
    ["8","11","14","18446744073709551616","INT8(-4)","BYTE(3)","BYTE(129)"]);
  await assert.rejects(execute("ROL DREAM[0], 5, 1;"),/larghezza/);
});

test("confronti esatti, condizioni, dominio e SIGNAL dopo una sola lettura",async () => {
  assert.deepEqual(await execute(
    "GT DREAM[0], INPUT, 100; IF DREAM[0] == TRUE : OUTPUT = SIGNAL; "+
    "? DOMAIN(SIGNAL) == BYTE : OUTPUT = 1; WAIT SIGNAL >= 101; "+
    "LT DREAM[0], RATIONAL(1,3), 0.3333333333333334; OUTPUT = DREAM[0]; "+
    "GE DREAM[0], 9007199254740992, 9007199254740993; OUTPUT = DREAM[0]; "+
    "LE DREAM[0], -2, -2; OUTPUT = DREAM[0]; EQ DREAM[0], 1, 1.0; OUTPUT = DREAM[0]; "+
    "NE DREAM[0], 1, 1; OUTPUT = DREAM[0];","OUTPUT = BYTE(101);"),
    ["BYTE(101)","1","BOOL(TRUE)","BOOL(FALSE)","BOOL(TRUE)","BOOL(TRUE)","BOOL(FALSE)"]);
});

test("immaginari, complessi e perdita del dominio quando il risultato esce dal dominio",async () => {
  assert.deepEqual(await execute(
    "MUL DREAM[0], INPUT, IMAGINARY(2); OUTPUT = DREAM[0]; "+
    "DIV DREAM[0], SIGNAL, IMAGINARY(2); OUTPUT = DREAM[0]; "+
    "ADD DREAM[0], SIGNAL, IMAGINARY(2); OUTPUT = DREAM[0]; "+
    "ADD DREAM[0], SIGNAL, 2; IF DOMAIN(DREAM[0]) == NULL : OUTPUT = DREAM[0]; "+
    "MUL DREAM[0], COMPLEX(2,3), COMPLEX(4,5); OUTPUT = DREAM[0]; "+
    "DIV DREAM[0], COMPLEX(4,5); OUTPUT = DREAM[0]; "+
    "CONJ DREAM[0]; OUTPUT = DREAM[0]; ABS DREAM[0], COMPLEX(3,4); OUTPUT = DREAM[0];",
    "OUTPUT = IMAGINARY(3);"),["-6","1.5","IMAGINARY(5)","2+3i","COMPLEX(-7,22)","COMPLEX(2,3)","COMPLEX(2,-3)","5"]);
});

test("frazioni complesse in FIFO, confronto indefinito e salvataggio",async () => {
  const z = "COMPLEX(RATIONAL(1,3),RATIONAL(2,5))";
  assert.deepEqual(await execute(
    "REAL DREAM[0], INPUT; OUTPUT = DREAM[0]; IMAG DREAM[0], SIGNAL; OUTPUT = DREAM[0]; "+
    "IF SIGNAL == "+z+" : OUTPUT = 1; IF SIGNAL > 0 : OUTPUT = 2; "+
    "GT DREAM[0], SIGNAL, COMPLEX(1,1); IF DREAM[0] == NULL : OUTPUT = 3; "+
    "EQ DREAM[0], SIGNAL, COMPLEX(1,1); OUTPUT = DREAM[0];",
    "OUTPUT = "+z+";"),["1/3","0.4","1","3","BOOL(FALSE)"]);
  const [rec] = compileSource("[A]({Dream: 0 = "+z+";} {Kernel: OUTPUT = DREAM[0];})");
  assert.deepEqual(dreamFromBackup(filesFor(rec)["A.CBK"]),rec.dream);
});

test("il modulo mantiene le radici esatte e approssima quelle irrazionali",async () => {
  assert.deepEqual(await execute(
    "ABS DREAM[0], COMPLEX(RATIONAL(3,7),RATIONAL(4,7)); OUTPUT = DREAM[0]; "+
    "ABS DREAM[0], COMPLEX(1,1); OUTPUT = DREAM[0]; "+
    "IF DOMAIN(BYTE(1)) == BYTE : OUTPUT = 1;"),["5/7","DOUBLE("+Math.SQRT2+")","1"]);
  for (const op of ["GT","LT","GE","LE"]) {
    assert.equal(arithmetic(op,numericConstant("COMPLEX(1,0)"),"1"),null);
    assert.equal(arithmetic(op,"1",numericConstant("IMAGINARY(1)")),null);
  }
});
