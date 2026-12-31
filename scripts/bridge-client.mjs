import {Bridge} from "../src/cellc/bridge.mjs";

const [machine="C1",port="5193",host="127.0.0.1"]=process.argv.slice(2);
const bridge=new Bridge();
try {
  const info=await bridge.connectNative(machine,{host,port:Number(port)});
  console.log(info.machine,info.version,info.transport);
  for (const stimulus of ["10","12","20"]) {
    for (const value of await bridge.exchange(machine,stimulus)) console.log(value);
  }
} finally {
  await bridge.close();
}
