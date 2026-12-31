import {once} from "node:events";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {compileSource} from "./compile.mjs";
import {createCell,connect,openThreads,runStimulatedCell} from "./cell.mjs";
import {prepareExecution} from "./run.mjs";
import {MACHINE_VERSION} from "./version.mjs";
import {bridgeCredentials} from "./transport.mjs";
import {nativeServer,nativeRelay} from "./native-link.mjs";

export function serveProgram(source,{entry,exit=entry,machine="Node",output:onDevice,...options}) {
  const records=compileSource(source);
  const cells=openThreads(connect(records.map(createCell),records.entry,records.routes));
  const controller=new AbortController();
  const execution=prepareExecution({cells},undefined,{machine:{id:machine},signal:controller.signal,output:onDevice});
  const input=execution.machine.names.get(entry),output=execution.machine.names.get(exit);
  if (!input || !output || output.ordinatore) throw new Error("Indicare ingresso e cellula di uscita");
  const server=nativeServer({...options,machine,version:MACHINE_VERSION},async stimulus=>{
    await runStimulatedCell(input,stimulus,execution.deliver);
    await execution.drain();
    const fifo=execution.machine.port(output,"OUTPUT").channel;
    const values=[];
    while (fifo.fifo.length) values.push(execution.machine.dequeue(fifo));
    return values;
  });
  server.once("close",()=>controller.abort());
  return server;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [mode,file,port,entry,exit,name]=process.argv.slice(2);
  let server;
  if (mode==="worker") {
    const {replicaServer}=await import("./native-replicas.mjs");
    server=replicaServer({machine:port,port:Number(file)});
  } else if (mode==="serve") {
    server=serveProgram(readFileSync(file,"utf8"),{entry,exit,machine:name,port:Number(port)});
  } else if (mode==="publish") {
    server=nativeRelay({host:file,port:Number(port),credentials:bridgeCredentials()},{port:Number(entry)});
  } else if (mode==="tunnel") {
    server=nativeRelay({port:Number(file)},{host:port,port:Number(entry),credentials:bridgeCredentials()});
  } else throw new Error("worker PORT NAME | serve FILE PORT IN [OUT NAME] | publish HOST PORT LOCAL_PORT | tunnel LOCAL_PORT HOST PORT");
  await once(server,"listening");
  console.log("CEL/3 "+server.address().address+":"+server.address().port);
}
