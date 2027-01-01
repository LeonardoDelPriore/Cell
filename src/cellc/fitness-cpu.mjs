import {isDeepStrictEqual} from "node:util";

// A single process CPU sample can include unrelated work (GC, other threads).
export const CPU_MARGIN_US=32000;

function confirm(first,second,third) {
  const values=[];
  for (const trial of [first,second,third]) {
    if (!trial) throw new Error("Incomplete Fitness replay");
    const metrics=trial.metrics ?? trial;
    values.push(metrics.cpu);
    metrics.cpu=0;
    if (!isDeepStrictEqual(first,trial)) throw new Error("Inconsistent Fitness replay");
  }
  (first.metrics ?? first).cpu=values.sort((a,b)=>a-b)[1];
  return first;
}

export function measureTrial(run) {
  const first=run();
  if (!first || (first.metrics ?? first).cpu<=CPU_MARGIN_US) return first;
  return confirm(first,run(),run());
}

export async function measureNetwork(run) {
  const first=await run();
  if (!first || first.metrics.cpu<=CPU_MARGIN_US) return first;
  return confirm(first,await run(),await run());
}
