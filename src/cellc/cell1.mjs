// CELL/1 value codec for CEL/3. No host endian or floating conversion.
import {typed,wrappedTree,anomaliesOf,numericExpression,spelling} from "./numbers.mjs";
import {Wire,portableCode,executable} from "./portable.mjs";

import {limit,maxNodes,variable,readDictionary,writeDictionary} from "./dictionary.mjs";
export {limit,readDictionary,writeDictionary};
const names={1:null,2:"BYTE",3:"INT",19:"BOOL",20:"DURATION",21:"BIT",22:"UINT",
  23:"INT8",24:"INT16",25:"INT32",26:"INT64",27:"UINT8",28:"UINT16",29:"UINT32",
  30:"UINT64",31:"DECIMAL",32:"FLOAT",33:"DOUBLE",34:"RATIONAL",35:"CHAR",
  36:"IMAGINARY",37:"COMPLEX"};
const devices=[null,"VIDEO","AUDIO","PRINTER","KEYBOARD","MOUSE","NATURAL"];
const deviceName=/^[A-Z][A-Z0-9_]{0,62}$/;
const ids=new Map(Object.entries(names).map(([id,name])=>[name,Number(id)]));
const utf8=new TextDecoder("utf8",{fatal:true});
const uint=/^(0|[1-9]\d*)$/;
const decimal=/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+|\/[1-9]\d*)?$/;
const invalid=()=>{throw new Error("Valore CELL/1 non valido");};
function numberBytes(value) {
  if (uint.test(value) && value.length<=20 && BigInt(value)<=0xffffffffffffffffn) {
    const b=Buffer.alloc(8); b.writeBigUInt64LE(BigInt(value));
    let n=8; while(n>1 && !b[n-1]) --n;
    return b.subarray(0,n);
  }
  if (value.length>20001 || !value.split(",").every(x=>decimal.test(x))) invalid();
  return Buffer.from(value+"\0");
}
export function encodeValue(value,list=false) {
  const chunks=[];
  let size=0,nodes=0;
  function emit(b) {
    size+=b.length;
    if (size>limit) invalid();
    chunks.push(b);
  }
  function write(x,depth,sequence=false,json=false) {
    if (++nodes>maxNodes || depth>96) invalid();
    let domain,data,entries;
    const stack=anomaliesOf(x);
    if (wrappedTree(x)) x=x.data;
    if (x?.type==="cell-stream") x=new Wire(42,Object.entries(x.data));
    if (x?.type==="cell-code") x=portableCode(x,ids);
    if (x?.type==="RNA" && typeof x.code==="string")
      x={...x,code:{type:"cell-code",code:x.code}};
    if (x?.type==="cell-fifo" && Array.isArray(x.channels)) {
      const field=fn=>Object.fromEntries(x.channels.map(c=>[c.key,fn(c)]));
      x=new Wire(41,[["19",field(c=>Object.fromEntries(c.items.map((v,i)=>[i+1,v])))],
        ["22",field(c=>c.last)],["21",field(c=>c.signal)]]);
    }
    if (x instanceof Wire) {
      domain=x.domain;
      if (Array.isArray(x.value)) entries=x.value;
      else if (domain===39) data=Buffer.from(x.value);
      else if (domain===18) {
        if (!deviceName.test(x.value)) invalid();
        const id=devices.indexOf(x.value);
        data=id>0?Buffer.from([id]):Buffer.from(x.value+"\0");
      } else data=numberBytes(x.value);
    } else if (sequence) {
      domain=4; entries=x.map((v,i)=>[String(i+1),v]);
    } else if (x===null) {
      domain=0; data=Buffer.alloc(0);
    } else if (typeof x==="number" && Number.isFinite(x)) {
      domain=1;data=numberBytes(String(x));
    } else if (typeof x==="boolean") {
      domain=19;data=Buffer.from([Number(x)]);
    } else if (typed(x) || (!json && typeof x==="string" && decimal.test(x))) {
      domain=typed(x)?ids.get(x.domain):1;
      let text=typed(x)?x.value:x;
      if (domain===19) text=text==="TRUE"?"1":"0";
      if (domain===35) text=String(text.codePointAt(0));
      if (x.real!=null && x.imag!=null) text=x.real+","+x.imag;
      data=numberBytes(text);
    } else if (typeof x==="string") {
      domain=39; data=Buffer.from(x);
    } else if (x?.type==="cell1-wire" && typeof x.bytes==="string") {
      const raw=Buffer.from(x.bytes,"base64");
      if(readDictionary(raw).domain!==x.domain) invalid();
      emit(raw); return;
    } else if (Array.isArray(x)) {
      domain=43;entries=x.map((v,i)=>[String(i+1),v]);
    } else if (x && typeof x==="object" && (x.type || json)) {
      domain=44;
      entries=Object.entries(x).filter(([,v])=>v!==undefined).map(([k,v])=>[new Wire(39,k),v]);
    } else if (x && typeof x==="object") {
      domain=4;
      entries=Object.entries(x).map(([k,v])=>{
        if (k==="NULL") return [null,v];
        if (/^[A-Z0-9]+\([-+0-9.eE,TRUEFALS]+\)$/.test(k)) {
          const key=numericExpression(k,s=>s);
          if (typed(key) && spelling(key)===k) return [key,v];
        }
        return [k,v];
      });
    } else {
      invalid();
    }
    emit(Buffer.concat([variable(domain),Buffer.from([(entries?1:0)|(stack?2:0)]),
      variable(entries?entries.length:data.length)]));
    if (entries) for (const [k,v] of entries) { write(k,depth+1); write(v,depth+1,false,domain===43||domain===44); }
    else emit(data);
    if (stack) write(Object.values(stack),depth+1,true);
  }
  write(value,0,list);
  return Buffer.concat(chunks,size);
}
export function decodeValue(bytes,list=false,structure=false) {
  const root=readDictionary(bytes);
  function read(node,sequence=false,json=false) {
    const {domain:d,raw}=node;
    const n=(node.pairs??node.bytes).length;
    if (sequence && (d!==4 || !node.pairs || node.anomaly)) invalid();
    let x,opaque=false;
    if(!structure && d===6)
      return {type:"cell1-wire",domain:d,bytes:raw.toString("base64")};
    if (node.pairs) {
      const entries=[],seen=new Set();
      for (let i=0;i<n;i++) {
        const rawKey=read(node.pairs[i][0],false,d===44),v=read(node.pairs[i][1],false,d===44||d===43);
        const key=rawKey===null?"NULL":typed(rawKey)?spelling(rawKey):rawKey;
        if (sequence && key!==String(i+1)) invalid();
        if (typeof key!=="string" || seen.has(key)) opaque=true;
        seen.add(key); entries.push([structure?rawKey:key,v]);
      }
      if (sequence) return entries.map(pair=>pair[1]);
      if (structure) { x=new Wire(d,entries); opaque=false; }
      else if (d===43 && !opaque) {
        if(entries.some(([key],i)=>key!==String(i+1))) invalid();
        x=entries.map(([,v])=>v);
      } else if (d===44 && !opaque) {
        x=Object.fromEntries(entries);
        if (x.type==="cell-code" || x.type==="cell1-wire") invalid();
      }
      else if (d===42 && !opaque) x={type:"cell-stream",data:Object.fromEntries(entries)};
      else if (d===41 && !opaque) {
        const bank=Object.fromEntries(entries);
        if (!bank[19] || !bank[21] || !bank[22]) invalid();
        x={type:"cell-fifo",channels:Object.entries(bank[19]).map(([key,q])=>({key,items:Object.values(q),
          last:bank[22][key] ?? null,signal:bank[21][key] ?? null}))};
      }
      else if ((d!==15 && d!==4) || opaque || seen.has("type")) opaque=true;
      else x=Object.fromEntries(entries);
    } else {
      const b=node.bytes;
      if (d===0 && n) invalid();
      if (structure && d===18) {
        const name=n===1?devices[b[0]]:n>1 && !b[n-1]?utf8.decode(b.subarray(0,-1)):null;
        if (!name || !deviceName.test(name)) invalid();
        x=new Wire(18,name);
      } else if (structure && [5,7,8,14,16].includes(d)) {
        if (!n || n>8 || (n>1 && !b[n-1])) invalid();
        let k=0n;
        for (let i=n-1;i>=0;i--) k=(k<<8n)+BigInt(b[i]);
        x=new Wire(d,String(k));
      } else if (d===0) x=null;
      else if (d===39) x=structure && json ? new Wire(39,utf8.decode(b)) : utf8.decode(b);
      else if (Object.hasOwn(names,d)) {
        if (!n) invalid();
        let value;
        if (n>1 && !b[n-1]) {
          value=utf8.decode(b.subarray(0,-1));
          if (!value.split(",").every(part=>decimal.test(part))) invalid();
        } else {
          if (n>8) invalid();
          let v=0n; for (let i=n-1;i>=0;i--) v=(v<<8n)+BigInt(b[i]);
          value=String(v);
        }
        if ((d===19 && (n!==1 || b[0]>1)) || (d===2 && n!==1)) invalid();
        if (d===19) value=value==="1"?"TRUE":"FALSE";
        if (d===35) value=String.fromCodePoint(Number(value));
        x={type:"cell-number",domain:names[d],value};
        if (d!==35 && value.includes(",")) {
          const [real,imag]=value.split(",");
          Object.assign(x,{real,imag,value:(real==="0"?"":real+(imag.startsWith("-")?"":"+"))+imag+"i"});
        } else if (d===1 && !node.anomaly && !value.includes("/")) x=value;
      } else opaque=true;
    }
    if (node.anomaly) {
      const frames=read(node.anomaly,true);
      const anomaly=Object.fromEntries(frames.map((v,i)=>[i+1,v]));
      if (structure && !(x instanceof Wire)) {
        return {type:"cell1-wire",domain:d,bytes:raw.toString("base64")};
      }
      if (structure) x.anomaly=anomaly;
      else if (typed(x) || x?.type==="cell-stream") x.anomaly=anomaly;
      else if (!opaque && x && typeof x==="object") x={type:"cell-tree",data:x,anomaly};
      else opaque=true;
    }
    if (!structure && json && !node.anomaly) {
      if(d===1 && typeof x==="string") x=Number(x);
      if(d===19) x=x.value==="TRUE";
    }
    if (structure && x instanceof Wire) x.raw=raw;
    if (opaque) return {type:"cell1-wire",domain:d,bytes:raw.toString("base64")};
    return x;
  }
  return read(root,list);
}

export function codeValue(value,bindings) {
  const bytes=encodeValue({...value,bindings});
  const tree=readDictionary(bytes);
  if(tree.domain!==6) invalid();
  return {type:"cell1-wire",domain:6,bytes:bytes.toString("base64")};
}

export function executableCode(value,bindings) {
  if (value?.type!=="cell1-wire" || value.domain!==6) return value;
  const root=decodeValue(Buffer.from(value.bytes,"base64"),false,true);
  return executable(root,names,x=>x instanceof Wire?decodeValue(x.raw):x?.type==="cell1-wire"?decodeValue(Buffer.from(x.bytes,"base64")):x,bindings);
}
