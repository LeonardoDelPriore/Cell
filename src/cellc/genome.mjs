import {executableCode} from "./cell1.mjs";
import { createCell, connect } from "./cell.mjs";
import { CellError, compileKernelCode, holderName } from "./compile.mjs";
import { isCellCode } from "./numbers.mjs";

// Membership is a graph, not a JSON tree: repeated positions can share one
// cell. Never copy a live port, SIGNAL, scheduler, or an external endpoint.
export function genomeOf(root, collective) {
  const members=[], ids=new Map();
  function visit(cell) {
    if (ids.has(cell)) {
      const known=ids.get(cell);
      if (known===null) throw new CellError("Appartenenza circolare nel genoma");
      return known;
    }
    ids.set(cell,null);
    const places=cell.placeCells?.map(visit);
    const id=members.length;
    ids.set(cell,id);
    const keep=!cell.ordinatore || collective;
    members.push({name:cell.name,order:cell.ordinatore,places,numericSequence:cell.numericSequence,growth:cell.growth,
      opcode:cell.ordinatore ? undefined : cell.genotype,kernelImages:cell.kernelImages,
      dream:keep ? cell.areas.Dream : [],stats:keep ? cell.dreamStats : undefined,
      fitness:cell.areas.Fitness,kernelKeys:cell.kernelKeys,
      parentId:cell.parentId,origin:cell.runtime?.origin,device:cell.device,
      input:cell.runtime?.input.map(p=>p.key),output:cell.runtime?.output.map(p=>p.key)});
    return id;
  }
  const index=visit(root);
  const links=[];
  for (const [cell,id] of ids) for (const [i,bond] of cell.entanglements.output.entries()) {
    if (!bond?.dynamic) continue;
    const target=ids.get(bond.to);
    const j=bond.to?.entanglements?.input.indexOf(bond);
    links.push({id,key:cell.runtime.output[i]?.key ?? String(i+1),target,
      peer:target==null ? undefined : bond.to.runtime.input[j]?.key ?? String(j+1)});
  }
  return structuredClone({type:"cell-code",genome:{version:1,index,members,links}});
}

export const hasGenome=value=>value?.type==="cell-code" && value.genome?.version===1;
function buildGenome(value,name) {
  const {members,index,links}=structuredClone(value.genome);
  if (!Array.isArray(members) || !members.length || index!==members.length-1 || !Array.isArray(links))
    throw new CellError("Genoma non valido");
  // Validate the entire packet before creating any live instance.
  // The sender stores dependencies before their parent, including shared members.
  const reachable=new Set([index]);
  for (let i=index;i>=0;i--) {
    const record=members[i];
    if (!reachable.has(i) || !record || typeof record!=="object" ||
        (record.order ? !Array.isArray(record.places) : record.places!=null))
      throw new CellError("Membro del genoma non valido");
    for (const id of record.places ?? []) {
      if (!Number.isSafeInteger(id) || id<0 || id>=i) throw new CellError("Riferimento del genoma non valido");
      reachable.add(id);
    }
  }
  for (const link of links) {
    if (!link || !reachable.has(link.id) || (link.target!=null && !reachable.has(link.target)))
      throw new CellError("Legame del genoma non valido");
  }
  const cells=[];
  for (const record of members) {
    const {order,opcode,places=[],kernelKeys,parentId}=record;
    if (!Array.isArray(record.dream) || (!order && (!Array.isArray(opcode) || !opcode.every(s=>typeof s==="string"))))
      throw new CellError("Membro del genoma non valido");
    const program=order ? ["("+order+")",...places.map(i=>"=("+cells[i].name+")")] : opcode;
    const cell=createCell({name:name(Boolean(order)),opcode:program,growth:record.growth,kernelKeys,parentId,fitness:record.fitness});
    if (order && cell.ordinatore!==order) throw new CellError("Ordinatore del genoma non valido");
    cell.kernelImages=record.kernelImages;
    cell.areas.Dream=record.dream;
    cell.device=record.device;
    cell.dreamStats=record.stats;
    cell.portKeys={input:record.input,output:record.output};
    cells.push(cell);
  }
  connect(cells);
  return {cells,root:cells[index],members,links};
}

export function materialize(value,conversion,name,symbolic=false,bindings) {
  if (value==null) return;
  value=executableCode(value,bindings);
  const tissue=conversion.endsWith("[]");
  let batch;
  if (hasGenome(value)) {
    batch=buildGenome(value,name);
  } else {
    if (!conversion.includes("()")) return;
    let cell;
    if (isCellCode(value)) {
      cell=createCell({name:name(),opcode:compileKernelCode(value.code)});
    } else if (symbolic && typeof value==="string" && [...value].length===1 && !tissue) {
      cell=createCell({name:holderName("char",value),symbol:value,opcode:["('"+value+"')"]});
      return {cells:[cell],root:cell,symbol:value};
    } else {
      cell=createCell({name:name(),opcode:["INPUT","OUTPUT = DREAM[0]","SLEEP"]});
      cell.areas.Dream=[{input:"0",output:structuredClone(value),memoria:true}];
    }
    batch={cells:[cell],root:cell};
  }
  if (tissue && !batch.root.ordinatore) {
    const wrapper=createCell({name:name(true),opcode:["(1..n)","=("+batch.root.name+")"]});
    connect([batch.root,wrapper]);
    batch.cells.push(wrapper);
    batch.root=wrapper;
  }
  return batch;
}
