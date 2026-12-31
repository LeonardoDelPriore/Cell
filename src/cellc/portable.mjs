// CELL/1 identifiers follow native/cell.h. Keep typed keys and ordered pairs
// until the destination explicitly requests executable Kernel objects.
import {parseOrder,parseOpcode} from "./opcode.mjs";
import {parseAction} from "./expressions.mjs";
import {typed,spelling,numericExpression} from "./numbers.mjs";

export class Wire {
  constructor(domain,value) { this.domain=domain; this.value=value; }
}
const scalar=(d,n)=>new Wire(d,String(n));
const map=(pairs=[],d=4)=>new Wire(d,pairs);
const fields=(obj,d=15)=>map(Object.entries(obj).filter(([,v])=>v!==undefined),d);
const list=(values,d)=>map(values.map((v,i)=>[String(i+1),v]),d);
const fail=why=>{throw new Error("Genome CELL/1: "+why);};
function entries(x,d) {
  if (!(x instanceof Wire) || !Array.isArray(x.value) || (d && x.domain!==d)) fail("dictionary non valida");
  return x.value;
}
function get(x,n) {return entries(x).find(([key])=>key===String(n))?.[1];}
function sequence(x,d=4) {
  return entries(x,d).map(([k,v],i)=>{
    if (k!==String(i+1)) fail("sequenza non valida");
    return v;
  });
}
function index(s) {
  if (typeof s!=="string" || !/^(0|[1-9]\d*)$/.test(s) || !Number.isSafeInteger(Number(s))) fail("indice non valido");
  return Number(s);
}
function tag(x,d) {
  if (!(x instanceof Wire) || x.domain!==d) fail("dominio inatteso");
  return index(x.value);
}
const lifeStates={BIRTH:"1",RUNNING:"2",SLEEP:"3",CLONING:"4",MIGRATION:"5",FITNESS:"6",APOPTOSIS:"7",WAITING:"8"};
const operations={CONCAT:102,ADD:2,SUB:3,MUL:4,DIV:5,MOD:6,ROL:7,SLEEP:9,CLONE:12,DELETE:13,CLEAR:14,
  DELAY:15,WAKE:18,SWAP:25,MERGE:26,EQ:30,NE:31,GT:32,LT:33,GE:34,LE:35,
  AND:67,OR:68,XOR:69,SHL:70,SHR:71,ROR:72,NEG:73,NOT:74,ABS:75,REAL:76,IMAG:77,CONJ:78};
const refs={DREAM:50,INPUT:51,OUTPUT:52,SIGNAL:53,KERNEL:54,KERNELID:56,CELLID:57,
  PARENTID:58,AGE:61,STATE:62,CELL:80,MACHINE:99,VERSION:100};
const cursorFields={"FOR KEY":86,"FOR COUNT":87,"FOR POSITION":88,"FOR VALUE":89,FOR:90};
const moves=["","FIRST","LAST","NEXT","PREVIOUS","DOWN","UP"];
const directions=["","ASC","DESC","MIDDLE"];
const projections={ABS:75,REAL:76,IMAG:77,DOMAIN:60};
const functions={ADDRESS:83,ANOMALY:55,AVAILABLE:59,DOMAIN:60,EXISTS:64,SIZE:65};
const cmp={"==":30,"!=":31,">":32,"<":33,">=":34,"<=":35,AND:36,OR:37};
const nameOf=(names,id)=>Object.keys(names).find(k=>names[k]===id);
const op=(id,...args)=>map([[scalar(5,id),list(args)]],13);
const labels=["left","right","previous","code","operation","cell","kernel","event"];
const systemFields=["TIME","YEAR","ERA","ELAPSED","ZONE","MONTH","DAY","HOUR","MINUTE","SECOND","TEXT","OFFSET","DST","SOURCE","RESOLUTION","ACCURACY","type","version","aliases","rows","CLOCK"];
const fitnessRules=["stimoli veloci","stimoli in diminuzione","verifica tessuto","numeri grandi"];
const phases=["Clean","Clone","Mutation"];
function linesOf(code){
  const lines=(code.match(/(?:'[^']*'|[^';])+/g)??[]).map(s=>s.trim()).filter(Boolean);
  if(!lines.length) fail("Kernel vuoto");
  return lines;
}
function split(text) {
  const values=[];
  let depth=0,start=0,quote=false;
  for (let i=0;i<text.length;i++) {
    const ch=text[i];
    if (ch==="'") quote=!quote;
    if (quote) continue;
    if (ch==="(" || ch==="[") depth++;
    if (ch===")" || ch==="]") depth--;
    if (ch==="," && !depth) {values.push(text.slice(start,i).trim());start=i+1;}
  }
  if (depth || quote) fail("argomenti non bilanciati");
  values.push(text.slice(start).trim());
  return values;
}
function indices(s) {
  const result=[];
  let start=0,depth=0;
  for (let i=0;i<s.length;i++) {
    if (s[i]==="[") depth++;
    else if (s[i]==="]" && --depth===0) {
      result.push(s.slice(start+1,i)); start=i+1;
    } else if (!depth) fail("indice non valido");
  }
  if (start!==s.length) fail("indice incompleto");
  return result;
}
function compiler(domains,bindings) {
  function external(name){
    const id=bindings?.get(name);
    if(!id) fail("nome esterno al pacchetto "+name);
    return scalar(8,id);
  }
  function regValue(s){
    if(/^\(-?\d+\)$/.test(s)) return s.slice(1,-1);
    return /^-?\d+$/.test(s) ? s : op(63,register(s));
  }
  const names=new Map(labels.map((s,i)=>[s,i+1]));
  function register(name) {
    if (!names.has(name)) names.set(name,names.size+1);
    return String(names.get(name));
  }
  function literal(value,depth) {
    if (depth>32) fail("oggetto troppo profondo");
    if (value===null) return null;
    if (typeof value==="number" && Number.isFinite(value)) return scalar(1,value);
    if (typeof value==="boolean") return expr(value?"TRUE":"FALSE");
    if (typeof value==="string") return new Wire(39,value);
    if (Array.isArray(value)) return list(value.map(v=>literal(v,depth+1)),43);
    if (typeof value!=="object") fail("valore JSON fuori profilo");
    return map(Object.entries(value).map(([k,v])=>[
      new Wire(39,k),k==="code" && value.type==="RNA" && typeof v==="string"
        ? list(linesOf(v).map(instruction),6) : literal(v,depth+1)
    ]),44);
  }
  function connector(text,parse,collection) {
    const local=/^(INPUT|OUTPUT|SIGNAL) (\w+)(.*)$/.exec(text);
    if (local) return op(92,/^\d+$/.test(local[2]) ? local[2] : scalar(16,register(local[2])),
      collection && !local[3] ? op(refs[local[1]]) : parse(local[1]+local[3]));
    const match=/^(INPUT|OUTPUT)(?:\(([^)]+)\))?(.*)$/.exec(text);
    if (!match) fail("connettore non valido");
    const [,side,owner,path]=match;
    const port=collection && !path ? op(refs[side]) : parse(side+path);
    if (!owner) return port;
    if (!/^(?:CELLID|PARENTID|\d+|@\w+|DREAM\[\w+\])$/.test(owner))
      return op(82,external(owner),port);
    return op(82,parse(owner),port);
  }
  function expr(s,depth=0) {
    if (depth>32 || typeof s!=="string") fail("operando non valido");
    const next=x=>expr(x,depth+1);
    if (/^@\w+$/.test(s)) return op(63,register(s.slice(1)));
    if (s.startsWith("JSON@")) return literal(JSON.parse(Buffer.from(s.slice(5),"base64url").toString()),depth);
    if (Object.hasOwn(cursorFields,s)) return op(cursorFields[s]);
    if (/^(INPUT|OUTPUT|SIGNAL) /.test(s)) return connector(s,next,false);
    if (/^'[^']*'$/.test(s)) return map(Array.from(s.slice(1,-1),(value,i)=>
      [String(i+1),{type:"cell-number",domain:"CHAR",value}]),42);
    if (s==="STREAM") return scalar(14,42);
    if (s==="RNA") return op(109);
    if (/^RNA\(/.test(s)) return op(109,next(s.slice(4,-1)));
    if (depth && systemFields.includes(s)) return scalar(16,65536+systemFields.indexOf(s));
    if (/^TIME(?:\[\w+\])?$/.test(s)) return op(101,...indices(s.slice(4)).map(next));
    if (s.startsWith("MACHINE[TIME]")) return op(118,...indices(s.slice(7)).map(next));
    if (s==="FIFO" || s==="DREAM") return scalar(14,s==="FIFO"?41:4);
    if (s.startsWith("FOR VALUE[")) return op(89,...indices(s.slice(9)).map(next));
    if (s==="ADDRESS") return op(83);
    if (/^(INPUT|OUTPUT)\(/.test(s)) return connector(s,next,false);
    if (s==="NULL") return null;
    if (s==="BACKSPACE") return {type:"cell-number",domain:"CHAR",value:"\b"};
    if (s==="OFF") return s;
    if (/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(s)) return s;
    if (/^0[xXbB]/.test(s)) return String(BigInt(s));
    if (s==="TRUE" || s==="FALSE") return numericExpression(s,()=>null);
    if (Object.hasOwn(lifeStates,s)) return lifeStates[s];
    const state=/^(?:(PREVIOUS|NEXT) )?STATE(?:\((KERNEL\[.+\])\))?$/.exec(s);
    if (state) return op(state[1]==="PREVIOUS"?95:state[1]==="NEXT"?96:62,...(state[2]?[next(state[2])]:[]));
    if (s==="CELL_CODE" || s==="CELLCODE") return scalar(14,6);
    if (domains.has(s)) return scalar(14,domains.get(s));
    const ref=/^([A-Z]+)((?:\[.*\])?)$/.exec(s);
    if (ref && Object.hasOwn(refs,ref[1])) {
      const parts=indices(ref[2]).map(next);
      if (!parts.length && ["INPUT","OUTPUT","SIGNAL"].includes(ref[1])) parts.push("1");
      return op(refs[ref[1]],...parts);
    }
    const call=/^([A-Z0-9]+)\((.*)\)(.*)$/.exec(s);
    if (call) {
      const [,name,body,suffix]=call;
      if (name==="FIFO" || name==="DREAM") return op(name==="FIFO"?93:94,next(body));
      if (Object.hasOwn(functions,name)) return op(functions[name],next(body),...indices(suffix).map(next));
      if (domains.has(name) && !suffix) {
        if (name==="CHAR" && /^'.'$/u.test(body)) return op(66,scalar(14,35),String(body.codePointAt(1)));
        return op(66,scalar(14,domains.get(name)),...split(body).map(next));
      }
    }
    if (depth && /^\w+$/.test(s)) {
      if (!names.has(s)) names.set(s,names.size+1);
      return scalar(16,names.get(s));
    }
    fail("operando non portabile "+s);
  }
  function guard(g) {
    if (!g) fail("condizione assente");
    if (g.terms) return g.terms.map(guard).reduceRight((b,a)=>op(cmp[g.logic],a,b));
    if (!Object.hasOwn(cmp,g.operator)) fail("confronto non portabile");
    return op(cmp[g.operator],expr(g.left),expr(g.right));
  }
  function instruction(line) {
    if (line==="ADD DREAM") return op(79);
    if (line==="SOUND INPUT = OUTPUT") return op(24);
    if (/^DELAY \d+(?:\.\d+)?$/.test(line)) return op(15,expr(line.slice(6)));
    const step=parseOpcode(line);
    switch (step?.op) {
      case "write-dream": return op(103,...(step.value===undefined?[]:[step.value]));
      case "add-stream": return op(104,register(step.name));
      case "for": return op(105,register(step.name),...(step.start?[regValue(step.start)]:[]),regValue(step.limit));
      case "next": return op(106,register(step.name));
      case "assign": return op(107,register(step.name),regValue(step.source));
      case "mul": return op(108,register(step.name),register(step.source));
      case "sound": return op(110,step.hz);
      case "sound-input": return op(110);
      case "close": return op(111);
      case "write": return op(112);
      case "line-input": return op(113,register(step.name));
      case "print": return op(114,register(step.name));
      case "send-device": return op(115,external(step.name),...(step.value?[expr(step.value)]:[]));
    }
    switch (step?.function) {
      case "ADD INPUT": return op(116);
      case "WAIT OUTPUT": return op(81,external(step.source),expr(step.value),expr(step.output));
      case "CONDITION": return op(8,op(cmp[step.operator],expr(step.source),
        {type:"cell-number",domain:"CHAR",value:step.value}),op(1,expr("OUTPUT"),expr(step.output)));
      case "READ INPUT": return op(17,op(51),register(step.target));
      case "ALLOC PIXELS": return op(19,register(step.target));
      case "EACH": return op(20,register(step.target),register(step.source));
      case "LOOKUP":
        if (step.table!=="BITMAP_FONT") fail("tabella locale");
        return op(21,register(step.target),register(step.source));
      case "APPEND": return op(22,register(step.target),register(step.source));
      case "END EACH": return op(23);
      case "OUTPUT": if (step.output.startsWith("@")) return op(1,expr("OUTPUT"),expr(step.output));
    }
    const a=parseAction(line);
    if (!a) fail("istruzione non portabile "+line);
    if (a.wait) return op(16,guard(a.guard));
    let ins;
    if (a.book) {
      const criteria=a.sort.map(({field,direction})=>{
        const call=/^(DOMAIN|ABS|REAL|IMAG)\((.+)\)$/.exec(field);
        const projection=call ? op(projections[call[1]],expr(call[2])) : expr(field);
        return list([projection,String(directions.indexOf(direction))]);
      });
      const source=/^(INPUT|OUTPUT)/.test(a.operand) ? connector(a.operand,expr,true) :
        a.operand==="DREAM" ? op(50) : expr(a.operand);
      ins=op(a.keysOnly?84:91,source,a.filter?guard(a.filter):null,
        ...(criteria.length ? [list(criteria)] : []));
    } else if (a.move && moves.includes(a.move)) ins=op(85,String(moves.indexOf(a.move)));
    else if (a.table) ins=op(117,expr(a.target),new Wire(39,a.table),expr(a.operand));
    else if (a.consume) ins=op(10,expr(a.operand));
    else if (a.clear) ins=op(11,expr(a.target));
    else if (a.mutation && operations[a.mutation])
      ins=op(operations[a.mutation],expr(a.target),...(a.operand?[expr(a.operand)]:[]));
    else if (a.transition==="CLONING" && a.operand) ins=op(12,expr(a.operand));
    else if (a.transition && !a.operand && Object.hasOwn(lifeStates,a.transition))
      ins=a.veto ? op(97,lifeStates[a.transition]) : a.transition==="CLONING" ? op(12) : op(98,lifeStates[a.transition]);
    else if (a.control && operations[a.control])
      ins=op(operations[a.control],...(a.target?[expr(a.target)]:[]));
    else if (a.arithmetic && operations[a.function]) {
      const args=[expr(a.target)];
      if (!a.inPlace) args.push(expr(a.operand));
      if (a.addend!=null) args.push(expr(a.addend));
      ins=op(operations[a.function],...args);
    } else if (a.target && a.operand!=null && !a.arithmetic && !a.mutation && !a.table)
      ins=op(1,expr(a.target),expr(a.operand));
    else fail("istruzione fuori profilo "+line);
    return a.guard?op(8,guard(a.guard),ins):ins;
  }
  function key(s) {
    if (s==null || s==="NULL") return null;
    if (typed(s)) return s;
    s=String(s);
    if (/^[A-Z0-9]+\(/.test(s)) {
      const v=numericExpression(s,t=>t);
      if (typed(v)) return v;
    }
    return expr(s,1);
  }
  function fitness(value){
    if (!value) return undefined;
    return list(phases.map(phase=>list((value[phase]??[]).map(line=>{
      const i=fitnessRules.findIndex(rule=>line===rule || (rule==="numeri grandi" && /^numeri grandi \d+$/.test(line)));
      return i<0 ? instruction(line) : op(120+i,...(i===3?[line.split(" ")[2]]:[]));
    }))));
  }
  return {instruction,key,fitness};
}

function schema(seq) {
  if (!seq) fail("ordinatore non portabile");
  return fields({8:list(seq.stages.map(stage=>{
    const f={12:stage.independent?"1":undefined};
    if (stage.branches) f[43]=list(stage.branches.map(schema));
    else if ("slot" in stage) f[44]=stage.slot===null?null:String(stage.slot);
    else if (stage.token.startsWith("n")) {
      f[45]="1"; f[18]=stage.token.slice(2)||"0";
    } else f[18]=stage.token;
    return fields(f);
  })),46:seq.feedback?"1":undefined});
}
// Model counters are epigenetic. They accompany a living cell, never a
// machine-wide tolerance. Fields 132 and 140 match native/cell.h.
function modelFields(stats) {
  if (!stats || !(stats.computed || stats.checks || stats.hits || stats.anticipated)) return;
  const last=stats.last;
  return fields({1:stats.checks??0,2:stats.correct??0,3:stats.anticipated??0,
    4:stats.hits??0,5:stats.computed??0,6:last && fields({
      1:last.input,2:last.output,3:last.anticipate?1:undefined,5:last.verified,6:last.confidence
    },4)},4);
}
function readModel(model,unbox) {
  if (!model) return;
  const count=i=>index(get(model,i)??"0");
  const checks=count(1),correct=count(2),anticipated=count(3),last=get(model,6);
  if (correct>checks) fail("statistiche Dream incoerenti");
  return {checks,correct,anticipated,hits:count(4),computed:count(5),
    accuracy:checks?correct/checks:null,...(last?{last:{input:unbox(get(last,1)),output:unbox(get(last,2)),
      anticipate:get(last,3)==="1",verified:unbox(get(last,5)),confidence:Number(get(last,6))}}:{})};
}
export function portableCode(x,domains) {
  const {instruction,key,fitness}=compiler(domains,x.bindings);
  const kernel=lines=>list(lines.map(instruction),6);
  if (!x.genome) {
    if (typeof x.code!=="string") fail("Kernel assente");
    return kernel(linesOf(x.code));
  }
  const {members,index:root,links,version}=x.genome;
  if (version!==1 || !Array.isArray(members) || !members.length || root!==members.length-1)
    fail("radice non valida");
  const refs=[],cells=[],tissues=[],memories=[];
  const dream=rows=>map(rows.map(row=>[key(row.input),row.output]));
  const ports=keys=>map((keys??[]).map(k=>[key(k),map()]));
  const symbol=r=>r.opcode?.length===1 && /^\(\x27(.)\x27\)$/su.exec(r.opcode[0])?.[1];
  for (const r of members) {
    if (r.order) {
      const id=String(tissues.length+1),places=r.places.map(i=>refs[i]??fail("membro assente"));
      const t={8:list(places),9:"1"};
      if (r.order==="1..n" && places.length && r.places.every(i=>symbol(members[i]))) t[110]="1";
      if (r.order==="n-1=n") {
        if (places.length<2) fail("raccolta senza sorgenti");
        const branches=places.slice(0,-1).map((_,i)=>({stages:[{token:String(i+1)}]}));
        t[40]=schema({stages:[{branches},{token:"n",independent:true}]});
      } else if (r.order==="n") {
        t[40]=schema(parseOrder("+")); t[41]="0"; t[42]=map();
      } else if (r.order!=="1..n") t[40]=schema(parseOrder(r.order));
      if (r.growth && r.order!=="1..n" && r.order!=="n") {
        const {base,ids,orders}=r.growth;
        t[41]=String(base);
        t[42]=map(Object.entries(orders).map(([offset,path])=>[offset,list(path.map(k=>{
          const i=ids.indexOf(k);
          if (i<0 || !places[base+i]) fail("permutazione non valida");
          return places[base+i];
        }))]));
      }
      if (r.dream?.length) {
        const rows=dream(r.dream);
        // Keep verified sequence samples separate from device observations.
        memories.push([id,r.numericSequence
          ? map([[scalar(16,140),fields({6:rows,140:modelFields(r.stats)},4)]])
          : rows]);
      }
      tissues.push([id,fields(t)]);
      refs.push(scalar(8,id));
    } else {
      const endpoint=r.device?new Wire(18,r.device):undefined;
      const parts=[[]];
      for (const line of r.opcode) {
        if (line==="BEGIN KERNEL") parts.push([]);
        else parts.at(-1).push(line);
      }
      const id=String(cells.length+1),parent=key(r.parentId??id);
      const number=r.opcode.length===1 && /^RILASCIO (-?\d+)$/.exec(r.opcode[0]);
      if (number) parts[0]=["OUTPUT = "+number[1],"SLEEP"];
      const char=symbol(r);
      const marker=char ? {type:"cell-number",domain:"CHAR",value:char} : undefined;
      if (char) parts[0]=["READ INPUT prefix","OUTPUT = DREAM[0]","SLEEP"];
      const kernels=parts.flatMap((lines,i)=>lines.length ? [[key(r.kernelKeys?.[i]??String(i+1)),r.kernelImages?.[i]??kernel(lines)]] : []);
      const pending=(r.dream??[]).filter(row=>!row.memoria && !row.fissato && row.peso==="opcode");
      cells.push([id,fields({5:map(kernels),6:char ? map([["0",marker]]) : dream(r.dream),17:parent,110:marker,
        19:ports(r.input),20:ports(r.output),27:endpoint,32:fields({7:r.origin,17:parent,18:id,15:"0"},12),
        36:fitness(r.fitness),132:pending.length?map(pending.map(row=>[key(row.input),"1"])):undefined,
        140:modelFields(r.stats)},9)]);
      refs.push(scalar(7,id));
    }
  }
  const edges=links?.length?list(links.map(link=>{
    if(!refs[link.id] || (link.target!=null && !refs[link.target])) fail("legame senza membro");
    return fields({10:refs[link.id],11:refs[link.target]??null,52:key(link.key),51:link.peer==null?undefined:key(link.peer)});
  })):undefined;
  return fields({2:map(cells),3:map(tissues),4:edges,33:map(memories),55:refs[root],56:"1"},6);
}
function nativeKey(v) {
  if (v===null) return "NULL";
  if (typed(v)) return spelling(v);
  if (typeof v==="string" && /^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(v)) return v;
  if (v instanceof Wire && v.domain===16) return systemFields[tag(v,16)-65536]??labels[tag(v,16)-1]??"label"+tag(v,16);
  fail("chiave non portabile");
}
function readOrder(seq) {
  return sequence(get(seq,8)).map((stage,i)=>{
    const sep=i?(get(stage,12)?",":".."):"";
    const branches=get(stage,43),slot=get(stage,44);
    if (branches) return sep+"("+sequence(branches).map(readOrder).join(",")+")";
    if (slot!==undefined) return sep+(slot===null?"+":"+..k"+(index(slot)?"-"+slot:""));
    const id=index(get(stage,18));
    return sep+(get(stage,45)?(id?"n-"+id:"n"):String(id));
  }).join("")+(get(seq,46)?".":"");
}
function readOp(v) {
  const pairs=entries(v,13);
  if (pairs.length!==1) fail("primitiva non valida");
  return [tag(pairs[0][0],5),sequence(pairs[0][1])];
}
function decoder(names,bindings) {
  function external(ref){
    const id=tag(ref,8);
    const name=bindings?.get(id);
    if (!name || !/^[\w+-]+$/.test(name)) fail("riferimento esterno non risolto "+id);
    return name;
  }
  function literal(v) {
    if (v===null) return null;
    if(v instanceof Wire && v.domain===39) return v.value;
    if(typeof v==="string" && !Number.isFinite(Number(v))) return v;
    if(v instanceof Wire && v.domain===43) return sequence(v,43).map(literal);
    if(v instanceof Wire && v.domain===44) return Object.fromEntries(entries(v,44).map(([k,item])=>[literal(k),literal(item)]));
    if(v instanceof Wire && v.domain===6) return sequence(v,6).map(statement).join("; ")+";";
    if (typed(v) && v.domain==="BOOL") return v.value==="TRUE";
    if (typeof v==="string" && Number.isFinite(Number(v)) && String(Number(v))===v) return Number(v);
    return Object.fromEntries(entries(v,4).map(([k,item])=>[nativeKey(k),literal(item)]));
  }
  function expr(v) {
    if (typed(v) && v.domain==="CHAR" && v.value==="\b") return "BACKSPACE";
    if (v==="OFF") return v;
    if (v instanceof Wire && v.domain===42) return "'"+entries(v,42).map(([k,ch],i)=>{
      if (k!==String(i+1) || !typed(ch) || ch.domain!=="CHAR" || /['\r\n]/.test(ch.value))
        fail("letterale STREAM non valido");
      return ch.value;
    }).join("")+"'";
    if (v instanceof Wire && [4,43,44].includes(v.domain)) return "JSON@"+Buffer.from(JSON.stringify(literal(v))).toString("base64url");
    if (v instanceof Wire && v.domain===14) {
      const d=tag(v,14);
      return d===42?"STREAM":d===41?"FIFO":d===4?"DREAM":d===6?"CELL_CODE":names[d]??fail("dominio non disponibile");
    }
    if (!(v instanceof Wire) || v.domain===16) return nativeKey(v);
    const [id,args]=readOp(v),ref=nameOf(refs,id),fn=nameOf(functions,id);
    const cursor=nameOf(cursorFields,id);
    if (cursor && !args.length) return cursor;
    if (id===118) return "MACHINE"+args.map(x=>"["+expr(x)+"]").join("");
    if (id===101) return "TIME"+args.map(x=>"["+expr(x)+"]").join("");
    if (id===109) return args.length?"RNA("+expr(args[0])+")":"RNA";
    if (id===89) return "FOR VALUE"+args.map(x=>"["+expr(x)+"]").join("");
    if (id===92 && args.length===2) return expr(args[1]).replace(/^(INPUT|OUTPUT|SIGNAL)/,side=>side+" "+nativeKey(args[0]));
    if ((id===93 || id===94) && args.length===1) return (id===93?"FIFO":"DREAM")+"("+expr(args[0])+")";
    if (id===83 && !args.length) return "ADDRESS";
    if (id===82 && args.length===2) {
      const owner=args[0]?.domain===8?external(args[0]):expr(args[0]);
      const port=expr(args[1]);
      return port.replace(/^(INPUT|OUTPUT)/,side=>side+"("+owner+")");
    }
    if (id===62 || id===95 || id===96) {
      const prefix=id===95?"PREVIOUS ":id===96?"NEXT ":"";
      if (args.length>1) fail("stato Kernel non valido");
      return prefix+"STATE"+(args.length?"("+expr(args[0])+")":"");
    }
    if (ref) return ref+args.map(x=>"["+expr(x)+"]").join("");
    if (fn) return fn+"("+expr(args[0])+")"+args.slice(1).map(x=>"["+expr(x)+"]").join("");
    if (id===66) return expr(args[0])+"("+args.slice(1).map(expr).join(",")+")";
    if (id===63) return "@r"+index(args[0]);
    fail("espressione "+id);
  }
  function guard(v) {
    const [id,args]=readOp(v),sign=nameOf(cmp,id);
    if (!sign || args.length!==2) fail("condizione non valida");
    if (id>=36) return "("+args.map(guard).join(" "+sign+" ")+")";
    return args.map(expr).join(" "+sign+" ");
  }
  function statement(v) {
    const [id,args]=readOp(v);
    if (id===1) {
      const target=expr(args[0]),value=expr(args[1]);
      return (target==="OUTPUT[1]"?"OUTPUT":target)+" = "+value;
    }
    if (id===8) return "IF "+guard(args[0])+" : "+statement(args[1]);
    if (id===97 || id===98) {
      const state=nameOf(lifeStates,args[0]);
      if (args.length!==1 || !state || (id===98 && !["FITNESS","APOPTOSIS"].includes(state)))
        fail("transizione non valida");
      return id===97 ? "NOT "+(state==="CLONING"?"CLONE":state) : state;
    }
    const reg=n=>"r"+index(n);
    const oldValue=v=>v?.domain===13 ? expr(v).slice(1) : "("+expr(v)+")";
    if(id===81) return "IF OUTPUT("+external(args[0])+") == "+expr(args[1])+" : OUTPUT = "+expr(args[2]);
    if(id===103) return "SCRIVI DREAM"+(args.length?" "+expr(args[0]):"");
    if(id===104) return "ADD STREAM "+reg(args[0]);
    if(id===105) return "FOR ["+reg(args[0])+"], "+args.slice(1).map(oldValue).join(", ");
    if(id===106) return "NEXT "+reg(args[0]);
    if(id===107) return "= "+reg(args[0])+", "+oldValue(args[1]);
    if(id===108) return "* "+reg(args[0])+", "+reg(args[1]);
    if(id===110) return "SOUND"+(args.length?" "+expr(args[0]):"");
    if(id===111) return "CLOSE";
    if(id===112) return "WRITE";
    if(id===113) return "Line Input #1, "+reg(args[0]);
    if(id===114) return "GUI_PRINT "+reg(args[0]);
    if(id===115) return "SEND ["+external(args[0])+"]"+(args.length>1?", "+expr(args[1]):"");
    if(id===116) return "ADD INPUT";
    if(id===117) return "LOOKUP "+expr(args[0])+" "+args[1]+" "+expr(args[2]);
    if(id>=120 && id<=123) return fitnessRules[id-120]+(id===123?" "+expr(args[0]):"");
    if (id===10) return expr(args[0]);
    if (id===11) return "CLEAR ANOMALY("+expr(args[0])+")";
    if (id===16) return "WAIT "+guard(args[0]);
    if (id===17 && ["INPUT","INPUT[1]"].includes(expr(args[0]))) return "READ INPUT r"+index(args[1]);
    if (id===19) return "ALLOC PIXELS r"+index(args[0]);
    if (id===20) return "EACH r"+index(args[0])+" IN r"+index(args[1]);
    if (id===21) return "LOOKUP r"+index(args[0])+" BITMAP_FONT r"+index(args[1]);
    if (id===22) return "APPEND r"+index(args[0])+" r"+index(args[1]);
    if (id===23) return "END EACH";
    if (id===24) return "SOUND INPUT = OUTPUT";
    if (id===79) return "ADD DREAM";
    if ((id===84 || id===91) && args.length>=2 && args.length<=3) {
      const clauses=[];
      if (args.length===3) {
        for (const term of sequence(args[2])) {
          const pair=sequence(term);
          if (pair.length!==2) fail("criterio non valido");
          const [id,params]=readOp(pair[0]),fn=nameOf(projections,id);
          const field=fn ? params[0] : pair[0];
          const [kind]=readOp(field),direction=directions[index(pair[1])];
          if (!direction || kind<86 || kind>89 || (fn && params.length!==1)) fail("criterio non valido");
          clauses.push((fn?fn+"("+expr(field)+")":expr(field))+" "+direction);
        }
        if (!clauses.length) fail("ordine vuoto");
      }
      return "FOR "+expr(args[0])+(id===84?" FILTER KEY":args[1]?" FILTER":"")+(args[1]?" ("+guard(args[1])+")":"")+
        (clauses.length?" ORDER ("+clauses.join(", ")+")":"");
    }
    if (id===85 && args.length===1 && moves[index(args[0])]) return "FOR "+moves[index(args[0])];
    const verb=nameOf(operations,id);
    if (!verb) fail("primitiva "+id+" non disponibile");
    return verb+(args.length?" "+args.map(expr).join(", "):"");
  }
  return (code,fitness=false)=>sequence(code,fitness?4:6).map(v=>{
    const line=statement(v);
    if (fitness && fitnessRules.some(rule=>line===rule || line.startsWith(rule+" "))) return line;
    if (!parseOpcode(line) && !/^DELAY \d+$/.test(line)) fail("istruzione non disponibile "+line);
    return line;
  });
}

export function executable(root,names,unbox,bindings) {
  if (root?.domain!==6) fail("atteso CELL_CODE");
  const kernel=decoder(names,bindings);
  if (get(root,56)===undefined || get(root,56)?.domain===13) {
    return {type:"cell-code",code:kernel(root).join("; ")+";"};
  }
  if (get(root,56)!=="1") fail("versione non riconosciuta");
  const cells=new Map(entries(get(root,2),4)), tissues=new Map(entries(get(root,3),4));
  const memory=new Map(entries(get(root,33),4));
  const members=[],ids=new Map(),active=new Set();
  const dream=v=>v?entries(v,4).map(([k,x])=>({
    input:nativeKey(k),output:unbox(x),memoria:true,fissato:true
  })):[];
  const ports=v=>v?entries(v,4).map(([k])=>k instanceof Wire?nativeKey(k):k):[];
  function visit(ref,depth) {
    if (!(ref instanceof Wire) || ![7,8].includes(ref.domain) || depth>32) fail("riferimento non valido");
    const id=String(tag(ref,ref.domain)), token=ref.domain+"."+id;
    if (id==="0") fail("indice di membro nullo");
    if (ids.has(token)) return ids.get(token);
    if (active.has(token) || active.size+members.length>=4096) fail("appartenenza circolare o rete troppo grande");
    active.add(token);
    let r;
    if (ref.domain===7) {
      const c=cells.get(id);
      if (c?.domain!==9) fail("cellula assente");
      const endpoint=get(c,27);
      if (endpoint!==undefined && endpoint?.domain!==18) fail("device non valido");
      const opcode=[],kernelKeys=[],kernelImages=[];
      for (const [k,v] of entries(get(c,5),4)) {
        if (opcode.length) opcode.push("BEGIN KERNEL");
        kernelKeys.push(k instanceof Wire?nativeKey(k):k);
        if(!sequence(v,6).length) fail("Kernel vuoto");
        kernelImages.push({type:"cell1-wire",domain:6,bytes:v.raw.toString("base64")});
        opcode.push(...kernel(v));
      }
      const symbol=get(c,110);
      if (typed(symbol) && symbol.domain==="CHAR") opcode.splice(0,opcode.length,"(\x27"+symbol.value+"\x27)");
      const origin=get(c,32);
      r={opcode,kernelKeys,kernelImages,device:endpoint?.value,parentId:get(c,17),origin:origin && get(origin,7),
        dream:dream(get(c,6)),input:ports(get(c,19)),output:ports(get(c,20)),
        fitness:get(c,36)?Object.fromEntries(sequence(get(c,36)).map((v,i)=>[phases[i],kernel(v,true)])):null};
      const stats=readModel(get(c,140),unbox);
      if (stats) r.stats=stats;
      if (opcode[0]==="ADD DREAM") {
        const pending=new Set(get(c,132)?entries(get(c,132),4).map(([k])=>nativeKey(k)):[]);
        for (const row of r.dream) {
          row.memoria=false;
          row.fissato=row.output!=null && !pending.has(row.input);
          row.frequenza=row.fissato?1:0;
          row.peso=row.fissato?"tabella":"opcode";
          pending.delete(row.input);
        }
        for (const input of pending) r.dream.push({input,output:null,peso:"opcode",memoria:false,fissato:false,frequenza:0});
      }
    } else {
      const t=tissues.get(id);
      if (t?.domain!==15) fail("trama assente");
      const places=sequence(get(t,8)).map(p=>visit(p,depth+1));
      const order=get(t,40)?readOrder(get(t,40)):"1..n";
      const mem=memory.get(id);
      const bank=mem && entries(mem,4).find(([key])=>
        key instanceof Wire && key.domain===16 && tag(key,16)===140)?.[1];
      r={order,places,dream:dream(bank ? get(bank,6) : mem)};
      if (bank) {
        r.numericSequence=true;
        r.stats=readModel(get(bank,140),unbox);
        for (const row of r.dream) { row.memoria=false; row.frequenza=1; }
      }
      if (get(t,42)) {
        const base=index(get(t,41)),orders={};
        if (base>places.length) fail("posti iniziali non validi");
        const ids=places.slice(base).map((_,i)=>i);
        for (const [offset,path] of entries(get(t,42),4)) {
          const permutation=sequence(path).map(ref=>places.indexOf(visit(ref,depth+1),base)-base);
          if (permutation.length!==ids.length || new Set(permutation).size!==ids.length ||
              permutation.some(n=>n<0)) fail("permutazione non valida");
          orders[index(offset)]=permutation;
        }
        r.growth={base,orders,ids,next:ids.length};
      }
    }
    const position=members.length;
    members.push({...r,name:"member"+position});
    ids.set(token,position); active.delete(token);
    return position;
  }
  const position=visit(get(root,55),0);
  if (members.length!==cells.size+tissues.size) fail("membro irraggiungibile");
  const links=get(root,4) ? sequence(get(root,4)).map(edge=>{
    const ref=get(edge,11), peer=get(edge,51);
    return {id:visit(get(edge,10),0),target:ref===null?undefined:visit(ref,0),
      key:nativeKey(get(edge,52)),peer:peer===undefined?undefined:nativeKey(peer)};
  }) : [];
  return {type:"cell-code",genome:{version:1,index:position,members,links}};
}
