import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Archive, seal, sync } from "./chain.mjs";
import { readState, writeState } from "./checkpoint.mjs";

const readJSON=file=>JSON.parse(fs.readFileSync(file,"utf8"));
const cells=state=>state.kind==="execution" ? state.cells :
  state.sessions.flatMap(s=>s.replicas.flatMap(r=>r.snapshot.cells));
const keyOf=c=>c.runtime.origin+"/"+c.runtime.address;
const work=c=>c?.runtime.work ?? 0;

// The same physical clone can survive on two hosts. A deliberately created
// second clone has its own address and does not compete with its mother.
export function fitness(c) {
  const backlog=[...c.runtime.input,...c.runtime.output].reduce((n,p)=>n+p.fifo.length,0);
  return (1+(c.dreamStats?.accuracy ?? 0))/(1+Math.max(0,c.runtime.elapsed))/(1+backlog);
}

export function reconcile(local,remote,base,owner,other) {
  const original=new Map(cells(base).map(c=>[keyOf(c),c]));
  const peers=new Map(cells(remote).map(c=>[keyOf(c),c]));
  for (const cell of cells(local)) {
    const peer=peers.get(keyOf(cell)), before=original.get(keyOf(cell));
    if (!peer || !before || peer.runtime.retired || cell.runtime.retired || peer.runtime.standby) continue;
    const r=cell.runtime;
    const diverged=r.diverged || (!r.standby && (work(cell)>work(before) && work(peer)>work(before)));
    if (diverged) {
      r.diverged=true;
      const diff=fitness(cell)-fitness(peer);
      r.standby=diff<0 || (diff===0 && owner>other);
    } else if (work(cell)<=work(before) || r.standby) {
      // Keep local transport queues. Their channel cursors are not portable
      // between independent sessions. Synchronize genetic state only.
      for (const k of ["opcode","dream","fitness","dreamStats","kernelKeys"])
        cell[k]=structuredClone(peer[k]);
      r.kernels=structuredClone(peer.runtime.kernels);
      r.work=work(peer);
      r.ageMs=peer.runtime.ageMs;
      r.standby=true;
    }
  }
  return local;
}

export class Recovery {
  constructor({state,id,interval=5000,chain,lease=interval*4}) {
    if (!state || !id || !Number.isSafeInteger(interval) || interval<50 || interval>2147483647 ||
        !Number.isSafeInteger(lease) || lease<interval*2) throw Error("Configurazione persistenza non valida");
    Object.assign(this,{state,id,interval,lease,owner:randomUUID()});
    fs.mkdirSync(path.dirname(state),{recursive:true});
    if (chain) {
      this.key=readJSON(chain.key);
      this.store=new Archive(state+".blocks",this.key.publicKey);
      this.nodes=chain.nodes ?? [];
    }
  }

  activeNodes=new Set();
  async replicate() {
    if (!this.store) return;
    if (this.pending) return this.pending;
    this.pending=(async()=>{
      for (const url of this.nodes) {
        try { await sync(this.store,url); this.activeNodes.add(url); }
        catch (error) { this.activeNodes.delete(url); console.error("Blockchain",url,error.message); }
      }
    })().finally(()=>{this.pending=null;});
    return this.pending;
  }

  #meta=new Map();
  tips(skipSelf=false) {
    // A replacement may have appended to a live writer's latest block.
    // Keep that writer visible until its heartbeat expires.
    const tips=new Map();
    for (const id of this.store.heads()) {
      let cursor=id;
      while (cursor && !tips.has(cursor)) {
        let tip=this.#meta.get(cursor);
        if (!tip) {
          const {record}=this.store.read(cursor,this.key);
          const {owner,time,stopped,id:machine}=record;
          tip={id:cursor,record:{owner,time,stopped,id:machine},block:this.store.parents.get(cursor)};
          this.#meta.set(cursor,tip);
        }
        tips.set(cursor,tip);
        if (!this.live(tip) || tip.record.id!==this.id) break;
        cursor=tip.block.parent;
      }
    }
    const newest=new Map();
    for (const tip of tips.values()) {
      const prev=newest.get(tip.record.owner);
      if (!prev || prev.block.depth<tip.block.depth) newest.set(tip.record.owner,tip);
    }
    return [...newest.values()]
      .filter(x=>x.record.id===this.id && (!skipSelf || (x.record.owner!==this.owner && this.live(x))))
      .map(x=>this.store.read(x.id,this.key))
      .sort((a,b)=>b.record.time-a.record.time || a.id.localeCompare(b.id));
  }
  ancestor(a,b) {
    const parents=this.store.parents;
    while (a && b && a!==b) {
      if (parents.get(a).depth>=parents.get(b).depth) a=parents.get(a).parent;
      else b=parents.get(b).parent;
    }
    return a===b ? a : null;
  }

  async load() {
    const local=fs.existsSync(this.state) ? readState(this.state) : undefined;
    if (!this.store) {
      if (local && (local.machine!==this.id || local.kind==="head")) throw Error("Identità Machine diversa");
      return local;
    }
    await this.replicate();
    if (local?.prepared) this.store.put(local.hash,local.prepared);
    if (local) {
      if (local.kind!=="head" || local.machine!==this.id) throw Error("Archivio incompatibile");
      this.head=this.store.read(local.hash,this.key);
      if (this.head.record.id!==this.id) throw Error("Identità blocco diversa");
      this.owner=this.head.record.owner;
    }
    const tips=this.tips();
    if (!this.head && tips.length) {
      this.head=tips.find(t=>this.live(t) && cells(t.record.snapshot).some(c=>!c.runtime.standby)) ?? tips[0];
      // Recover onto a new host without starting a second active copy.
      this.owner=randomUUID();
    }
    if (!this.head) return;
    const snapshot=structuredClone(this.head.record.snapshot);
    this.resolve(snapshot);
    return snapshot;
  }
  live(tip) {
    return !tip.record.stopped && Date.now()-tip.record.time<this.lease;
  }
  resolve(snapshot) {
    if (!this.head) return;
    const rivals=this.tips(true);
    const blocked=new Set();
    const seen=new Set();
    for (const tip of rivals) {
      const common=this.ancestor(this.head.id,tip.id);
      if (!common) continue;
      const base=this.store.read(common,this.key).record.snapshot;
      const remote=tip.record.snapshot;
      for (const peer of cells(remote)) if (!peer.runtime.standby && !peer.runtime.retired) seen.add(keyOf(peer));
      reconcile(snapshot,remote,base,this.owner,tip.record.owner);
      for (const cell of cells(snapshot)) if (cell.runtime.standby && cell.runtime.diverged) blocked.add(keyOf(cell));
    }
    for (const c of cells(snapshot)) {
      if (!seen.has(keyOf(c))) c.runtime.standby=false;
      else if (blocked.has(keyOf(c))) c.runtime.standby=true;
    }
    return snapshot;
  }
  save(snapshot,stopped=false,file=this.state) {
    if (snapshot.machine!==this.id) throw Error("Identità Machine diversa");
    if (!this.store) { writeState(file,snapshot); return; }
    const record={id:this.id,owner:this.owner,time:Date.now(),stopped,snapshot};
    const next=seal(this.key,record,this.head);
    const marker={format:"cell-1",kind:"head",machine:this.id,hash:next.id};
    if (file!==this.state) {
      // The signed candidate is invisible to peers until the Monitor has
      // published the entire generation. A restart can finish this commit.
      writeState(file,{...marker,prepared:next.raw});
      this.prepared=next;
      return;
    }
    this.commit(next);
  }
  commit(next=this.prepared) {
    if (!next) return;
    this.store.put(next.id,next.raw);
    writeState(this.state,{format:"cell-1",kind:"head",machine:this.id,hash:next.id});
    this.#meta.set(next.id,{id:next.id,block:this.store.parents.get(next.id),
      record:{owner:this.owner,time:next.record.time,stopped:next.record.stopped,id:this.id}});
    this.head=next;
    this.prepared=null;
    void this.replicate();
  }
}
