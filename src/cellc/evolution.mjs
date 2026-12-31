import {createCell} from "./cell.mjs";
import {kernelSteps,readRegister} from "./kernel.mjs";
import {anomalous,spelling} from "./numbers.mjs";

// Exercise the private registers of a closed calculation. No Machine, FIFO,
// device, clock or user callback is reachable from these instruction kinds.
function replay(kernel,input,report,metric) {
  const memory=new Map();
  const count=step=>{
    if (step.function!=="READ INPUT" && ++report[metric]>100000)
      throw new RangeError("Fitness trial budget");
  };
  for (const step of kernelSteps(kernel.slice(1),memory,input,count)) {
    if (step.function!=="OUTPUT") throw new Error("Non-local trial");
    return readRegister(memory,step.output.slice(1));
  }
}

export function evolveProduct(parent) {
  if (!parent.memoizable || !parent.areas.Fitness || parent.areas.Fitness.Mutation?.length ||
      parent.runtime.disabled.includes("FITNESS")) return null;
  const code=parent.kernels[0];
  const [loop,mul,next,out]=code.slice(-4);
  if (loop?.op!=="for" || !/^(?:1|\(1\))$/.test(loop.start) || mul.op!=="mul" ||
      next.op!=="next" || next.name!==loop.name || mul.source!==loop.name ||
      mul.name===loop.name || out.output!=="@"+mul.name ||
      [mul.name,loop.name].includes(loop.limit) ||
      !code.slice(2,-4).every(s=>["add-stream","assign","mul"].includes(s.op))) return null;

  const opcode=parent.genotype.slice();
  opcode[opcode.length-4]="FOR ["+loop.name+"], (2), "+loop.limit;
  const report={tested:0,before:0,after:0,accepted:false};
  try {
    const candidate=createCell({name:parent.name,opcode}).kernels[0];
    for (const row of parent.areas.Dream) {
      if (row.memoria || !row.fissato || row.output==null) continue;
      report.tested++;
      if (!Number.isSafeInteger(Number(row.input)) || anomalous(row.output)) return {report};
      for (const [kernel,metric] of [[code,"before"],[candidate,"after"]]) {
        const answer=replay(kernel,row.input,report,metric);
        if (anomalous(answer) || spelling(answer)!==spelling(row.output)) return {report};
      }
    }
    report.accepted=report.tested>0 && report.after<report.before;
  } catch {
    // Invalid variants and exhausted trials leave both live programs intact.
    return {report};
  }
  return {report,opcode:report.accepted ? opcode : undefined};
}
