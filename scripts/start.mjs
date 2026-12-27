import { spawn } from "node:child_process";

// Keep the trial local even when a deployment environment is configured.
const env = { ...process.env, CELL_HOST:"127.0.0.1", CELL_MACHINE:"local",
  CELL_PUBLIC_PORT:"", CELL_TOKEN:"", CELL_CERT:"", CELL_KEY:"", CELL_ORIGINS:"" };
const children = [];
function stop(code) {
  if (process.exitCode !== undefined) return;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null) child.kill();
}
for (const signal of ["SIGINT","SIGTERM"]) process.on(signal, () => stop(0));
for (const args of [["src/cellc/server.mjs","5182","M2","M3"],["src/editor/server.mjs","4174"]]) {
  const child = spawn(process.execPath, args, {
    cwd:new URL("../",import.meta.url), env, windowsHide:true, stdio:"inherit",
  });
  children.push(child);
  child.once("error", error => { console.error(error.message); stop(1); });
  child.once("exit", code => stop(code ?? 1));
}
