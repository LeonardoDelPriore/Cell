// Lossless CELL/1 layer. A Dictionary is a list of typed pairs, never a JS
// object keyed by a string. Scalar payloads remain bytes, even for an unknown
// domain. This makes editing independent of the installed execution profile.
import {validCount} from "./operands.mjs";
export const maxNodes=1048576;
export const limit=16*1024*1024;
const magic=Buffer.from([67,69,76,76,1]);
const dictionaries=new Set([4,6,9,10,11,12,13,15,17,41,42,43,44]);
const bad=()=>{throw Error("Dictionary CELL/1 non valida");};
const unsigned=x=>typeof x==="bigint" ? x>=0n && x<=0xffffffffffffffffn : Number.isSafeInteger(x) && x>=0;
export function variable(n){
  if(!unsigned(n)) bad();
  let v=BigInt(n);
  const bytes=[];
  do { bytes.push(Number(v&127n)|(v>127n?128:0)); v>>=7n; }while(v);
  return Buffer.from(bytes);
}
export function ordinal(node){
  if(!node?.bytes || node.bytes.length>8 || !node.bytes.length) bad();
  let n=0n;
  for(let i=node.bytes.length-1;i>=0;i--) n=n*256n+BigInt(node.bytes[i]);
  return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):n;
}
export function numberKey(n){
  if(!unsigned(n)) bad();
  const b=Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  let i=8;
  while(i>1 && !b[i-1]) --i;
  return {domain:1,bytes:b.subarray(0,i)};
}
// Exactly the same equality as equal(a,b,false) in native/value.c.
function identity(node,depth=0){
  if(depth>96) bad();
  return String(node.domain)+(node.pairs ?
    "["+node.pairs.map(([k,v])=>identity(k,depth+1)+"="+identity(v,depth+1)).join(",")+"]" :
    ":"+Buffer.from(node.bytes).toString("base64"));
}
function position(node,key){
  const wanted=identity(key);
  return node.pairs.findIndex(([k])=>identity(k)===wanted);
}
export function getEntry(node,key){
  return node?.pairs?.[position(node,key)]?.[1];
}
export function putEntry(node,key,value){
  const i=position(node,key);
  if(i<0) node.pairs.push([key,value]);
  else node.pairs[i][1]=value;
}
export function deleteEntry(node,key){
  const i=position(node,key);
  if(i>=0) node.pairs.splice(i,1);
}
export function sequence(node,domain=4){
  if(node?.domain!==domain || !node.pairs) bad();
  return node.pairs.map(([k,v],i)=>{
    if(k.domain!==1 || !k.bytes || !Buffer.from(k.bytes).equals(numberKey(i+1).bytes)) bad();
    return v;
  });
}
function validate(node){
  const {domain:d,pairs,bytes:b,anomaly}=node;
  if(!unsigned(d) || (pairs!==undefined)===(b!==undefined)) bad();
  if(dictionaries.has(d) && !pairs) bad();
  if(pairs){
    if(!Array.isArray(pairs) || (d<=40 && !dictionaries.has(d))) bad();
    const seen=new Set();
    for(const [key] of pairs){
      const id=identity(key);
      if(seen.has(id)) bad();
      seen.add(id);
    }
    if(d===13){
      if(pairs.length!==1 || pairs[0][0].domain!==5) bad();
      const args=sequence(pairs[0][1]),op=ordinal(pairs[0][0]);
      if(!validCount(op,args.length)) bad();
      if([1,8,16].includes(op) && args[0].domain!==13) bad();
      if(op===8 && args[1].domain!==13) bad();
    }
  }else{
    if(!(b instanceof Uint8Array)) bad();
    if(d===0 && b.length || d===2 && b.length!==1 || d===19 && (b.length!==1||b[0]>1)) bad();
    if([5,7,8,14,16].includes(d) && (!b.length || b.length>8 || (b.length>1&&!b.at(-1)))) bad();
    if((d===1 || d===3 || (d>=20 && d<=37)) && !b.length) bad();
  }
  if(anomaly && !sequence(anomaly).length) bad();
}
export function readDictionary(bytes,{file=false}={}){
  if(!Buffer.isBuffer(bytes)) bytes=Buffer.from(bytes);
  if(!bytes.length || bytes.length>limit) bad();
  let pos=0,nodes=0;
  function readVar(){
    let n=0n;
    for(let i=0;i<10;i++){
      const b=bytes[pos++];
      if(b===undefined || (i===9 && b>1)) bad();
      n|=BigInt(b&127)<<BigInt(i*7);
      if(!(b&128)){
        if(i && !b) bad();
        return n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):n;
      }
    }
    bad();
  }
  if(file){
    if(!bytes.subarray(0,5).equals(magic)) bad();
    pos=5;
    if(readVar()!==bytes.length-pos) bad();
  }
  function read(depth){
    if(depth>96 || ++nodes>maxNodes) bad();
    const start=pos,domain=readVar(),flags=bytes[pos++],n=readVar(),node={domain};
    if(flags>3 || !Number.isSafeInteger(n) || n>bytes.length-pos) bad();
    if(flags&1){
      if(n>(maxNodes-nodes)/2 || n*6>bytes.length-pos) bad();
      node.pairs=[];
      for(let i=0;i<n;++i) node.pairs.push([read(depth+1),read(depth+1)]);
    }else{
      node.bytes=bytes.subarray(pos,pos+n);pos+=n;
    }
    if(flags&2) node.anomaly=read(depth+1);
    validate(node);
    Object.defineProperty(node,"raw",{value:bytes.subarray(start,pos)});
    return node;
  }
  const root=read(0);
  if(pos!==bytes.length) bad();
  return root;
}
export function writeDictionary(root,{file=false}={}){
  let nodes=0,size=0;
  const parts=[];
  function emit(b){if((size+=b.length)>limit) bad();parts.push(b);}
  function write(node,depth){
    if(++nodes>maxNodes || depth>96) bad();
    validate(node);
    emit(variable(node.domain));
    emit(Buffer.from([(node.pairs?1:0)|(node.anomaly?2:0)]));
    emit(variable((node.pairs??node.bytes).length));
    if(node.pairs) for(const [k,v] of node.pairs){write(k,depth+1);write(v,depth+1);}
    else emit(node.bytes);
    if(node.anomaly) write(node.anomaly,depth+1);
  }
  write(root,0);
  if(file){
    const len=variable(size);
    if(size+5+len.length>limit) bad();
    parts.unshift(magic,len);
  }
  return Buffer.concat(parts);
}
