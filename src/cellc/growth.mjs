import { parseOrder } from "./opcode.mjs";
import { CellError } from "./error.mjs";

// Membership is unique. An occurrence in an ordering is a path through
// one member, with its own ports. Equal offsets share the same permutation.
export function growthLayout(order,base) {
  const layout={base,next:0,ids:[],orders:{}};
  function scan({stages}) {
    for (const stage of stages) {
      if (stage.branches) stage.branches.forEach(scan);
      else if (stage.slot!=null) {
        layout.orders[stage.slot] ??= [];
      }
    }
  }
  scan(parseOrder(order));
  return layout;
}

export function insertPlace(layout,front=false) {
  const id=layout.next++;
  for (const [offset,order] of Object.entries(layout.orders))
    order.splice(front ? 0 : Math.max(0,order.length-Number(offset)),0,id);
  if (front) layout.ids.unshift(id);
  else layout.ids.push(id);
  return layout.base+layout.ids.indexOf(id);
}

export function removePlace(layout,position,front=false) {
  // Derive priority from the branches, ignoring legacy checkpoint.primary.
  let offset=0;
  for (const key of Object.keys(layout.orders)) offset=Math.max(offset,Number(key));
  const order=layout.orders[offset] ?? layout.ids;
  if (!order.length) return -1;
  const id=position==null ? order[front ? 0 : Math.max(0,order.length-1-offset)] :
    layout.ids[position-layout.base];
  if (id===undefined) return -1;
  const i=layout.ids.indexOf(id);
  layout.ids.splice(i,1);
  for (const list of Object.values(layout.orders)) list.splice(list.indexOf(id),1);
  return layout.base+i;
}

// Expand literal ranges only between consecutive fixed tokens. A dynamic
// path is always spliced as a sequence of individual visits, never a range.
export function planGrowth(order,layout,length,resolve) {
  if (layout.base+layout.ids.length!==length) throw new CellError("Posti dinamici incoerenti");
  const places=new Map(),edges=[];
  const positions=new Map(layout.ids.map((id,i)=>[id,layout.base+i]));
  function visit(key,index) {
    if (index==null) throw new CellError("Posto dinamico assente");
    places.set(key,index);
    return {inputs:[key],outputs:[key]};
  }
  function paths(branches) {
    const active=branches.filter(Boolean);
    return active.length ? {inputs:active.flatMap(p=>p.inputs),outputs:active.flatMap(p=>p.outputs)} : null;
  }
  function sequence({stages,feedback},prefix) {
    let current,last;
    function append(next,independent=false) {
      if (!next) return;
      if (current) for (const from of current.outputs) for (const to of next.inputs)
        edges.push({from,to,independent});
      current={inputs:current?.inputs ?? next.inputs,outputs:next.outputs};
    }
    for (const [i,stage] of stages.entries()) {
      const key=prefix+"."+i;
      if (stage.branches) {
        append(paths(stage.branches.map((b,j)=>sequence(b,key+"/"+j))),stage.independent);
      } else if ("slot" in stage) {
        const member=id=>visit(key+"+"+id,positions.get(id));
        if (stage.slot===null) append(paths(layout.ids.map(member)),stage.independent);
        else for (const id of layout.orders[stage.slot]) append(member(id),stage.independent);
      } else {
        const index=resolve(stage.token,length)-1;
        if (last!=null && last!==index) {
          const step=Math.sign(index-last);
          for (let j=last+step;j!==index;j+=step) append(visit(key+":"+j,j));
        }
        append(visit(key,index),stage.independent);
        last=index;
        continue;
      }
      last=undefined;
    }
    if (feedback && current) {
      for (const from of current.outputs) for (const to of current.inputs) edges.push({from,to,feedback:true});
      current.outputs=[];
    }
    return current;
  }
  const ends=sequence(parseOrder(order),"root") ?? {inputs:[],outputs:[]};
  return {places,edges,...ends};
}
