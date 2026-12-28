const el=id=>document.getElementById(id);
const panel=el("fleet"), host=el("fleet-host"), content=el("fleet-content"), message=el("fleet-message");
function node(tag,...items) {
  const x=document.createElement(tag);
  x.append(...items);
  return x;
}
function row(...items) {
  const x=node("div",...items);
  x.className="fleet-row";
  return x;
}
function button(label,fn) {
  const b=node("button",label);
  b.onclick=fn;
  return b;
}
function check(label,initial) {
  const input=node("input");
  input.type="checkbox";
  input.checked=Boolean(initial);
  return {input,label:node("label",input," "+label)};
}
const time=t=>t?new Date(t).toLocaleString():"nessun contatto";
function note(text,error=false) {
  message.textContent=text;
  message.className=error?"fleet-error":"";
}
async function send(action="status",details={}) {
  if (!host.value) return;
  content.inert=host.disabled=el("fleet-refresh").disabled=true;
  note("Connessione in corso…");
  try {
    const response=await fetch("/api/monitors",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({id:host.value,command:{action,...details}})});
    const data=await response.json();
    if (!response.ok) throw Error(data.error);
    render(data);
    note(action==="status"?"Collegato · "+time(Date.now()):"Richiesta completata · "+time(Date.now()));
  } catch (error) {note(error.message,true);}
  finally {content.inert=host.disabled=el("fleet-refresh").disabled=false;}
}
function render(data) {
  const {usage,limits}=data;
  content.replaceChildren(node("small","Identità "+data.id+" · "+data.fingerprint),
    node("p","CPU "+usage.cpu+"% · "+usage.cores+" core · "+usage.freeMB+" MiB RAM e "+usage.diskMB+" MiB disco liberi"),
    node("h3","Servizi"));
  for (const [name,text] of data.alarms) {
    const warning=node("p",name+" · "+text);
    warning.className="fleet-error";
    content.append(warning);
  }
  for (const {name,pid,ready,ids,time:stamp} of data.services) {
    const machine=name.startsWith("machine/");
    const label=name==="monitor"?"Monitor locale":machine?"Replica "+name.slice(8):"Blockchain "+name.slice(5);
    const line=row(node("strong",label),node("span",pid?(ready?"Attivo":"Avvio")+" · PID "+pid:"Fermo"));
    if (pid) line.append(button("Arresta",()=>{
      if (confirm("Arrestare "+label+" e i processi che gestisce?")) send("stop",{name});
    }));
    else if (!machine) line.append(button("Avvia",()=>send("start",{name})));
    content.append(line);
    if (ids?.length) content.append(node("small",ids.join(", ")+" · "+time(stamp)));
  }
  for (const m of data.reports) {
    content.append(node("p",m.machine+" · "+m.version+" · "+m.cells+" cellule · "+m.standby+" in standby · "+m.memoryMB+" MiB"),
      node("small","Ultima immagine "+time(m.time)+" · Blockchain "+(m.blockchain.join(", ")||"senza nodi sincronizzati")));
  }
  for (const m of data.machines) if (m.nodes.length)
    content.append(node("p",m.machine+" · Nodi configurati "+m.nodes.join(", ")));
  content.append(node("h3","Recupero su questo computer"));
  const mode=node("select");
  for (const value of ["MANUAL","AUTOMATIC","CONDITIONAL"]) mode.add(new Option(value,value));
  mode.value=data.policy.mode;
  const fields={},grid=node("div");
  grid.className="fleet-grid";
  for (const [key,label] of Object.entries({max:"Machine max",cpu:"CPU max (%)",freeMB:"RAM libera (MiB)",diskMB:"Disco libero (MiB)",cores:"Core minimi"})) {
    const field=fields[key]=node("input");
    field.type="number";field.value=data.policy[key];
    grid.append(node("label",label,field));
  }
  mode.onchange=()=>{grid.hidden=mode.value!=="CONDITIONAL";};
  mode.onchange();
  content.append(row(node("label","Politica ",mode),button("Salva politica",()=>{
    const policy={mode:mode.value};
    for (const [key,field] of Object.entries(fields)) policy[key]=field.valueAsNumber;
    send("policy",{policy});
  })),grid,node("small","Limiti locali sempre attivi · "+limits.max+" Machine · "+limits.freeMB+" MiB RAM · "+limits.diskMB+" MiB disco"));
  for (const {id,from,reason} of data.recover) {
    const run=button("Recupera",()=>send("recover",{name:id,from}));
    run.disabled=!!reason || data.services.some(s=>s.name==="machine/"+id && s.pid);
    content.append(row(node("strong",id+" da "+from),node("small",reason??"Autorizzata"),run));
  }
  content.append(node("h3","Fiducia e deleghe"));
  const selection=[];
  for (const peer of data.peers) {
    const box=node("fieldset",node("legend",peer.id+" · "+time(peer.time)),node("small",peer.fingerprint));
    const accept=check("Accetta recuperi da "+peer.id,peer.accept);
    const coordinate=check("Consenti a "+peer.id+" di salvare e ripristinare il gruppo",peer.coordinate);
    const machines=data.machines.map(m=>({...check("Delega "+m.machine,peer.delegate?.includes(m.machine)),id:m.machine}));
    box.append(row(accept.label,coordinate.label),row(...machines.map(x=>x.label)),
      button("Salva permessi",()=>send("trust",{name:peer.id,accept:accept.input.checked,coordinate:coordinate.input.checked,
        delegate:machines.filter(m=>m.input.checked).map(m=>m.id)})));
    content.append(box);
    if (peer.direct) selection.push({...check(peer.id),id:peer.id});
  }
  if (!data.peers.length) content.append(node("p","Nessun Monitor remoto registrato."));
  if (selection.length || data.shared) {
    content.append(node("h3","Generazione condivisa"),row(...selection.map(s=>s.label),
      button("Salva insieme",()=>send("pin",{members:selection.filter(s=>s.input.checked).map(s=>s.id)}))));
    if (data.shared) content.append(node("small",data.shared.members.join(" · ")+" · "+data.shared.epoch),
      row(button("Ripristina gruppo",()=>{
        if (confirm("Riavviare tutti i gruppi dalla generazione condivisa? Le modifiche successive andranno perse.")) send("restore");
      })));
    if (data.decision) content.append(node("p","Ripristino in attesa di "+data.decision.remaining.join(", ")));
  }
}
el("manage-fleet").onclick=async()=>{
  panel.showModal();
  content.replaceChildren();
  note("Caricamento…");
  try {
    const list=await (await fetch("/api/monitors")).json();
    host.replaceChildren(...list.map(id=>new Option(id,id)));
    if (list.length) await send();
    else note("Nessun profilo. Imposta CELL_STUDIO_MONITORS sul server Studio. Esempio in examples/fleet/studio.json.");
  } catch (error) {note(error.message,true);}
};
host.onchange=()=>{content.replaceChildren();send();};
el("fleet-refresh").onclick=()=>send();
el("fleet-close").onclick=()=>panel.close();
