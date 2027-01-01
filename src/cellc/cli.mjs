import { stream } from "./numbers.mjs";
import { Bridge } from "./bridge.mjs";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import fs from "node:fs";
import path from "node:path";
import { CellError, compileSource, dreamFromBackup, fitnessFromBackup, filesFor } from "./compile.mjs";
import { formatLiving, formatPhase, formatSession, runCell, runPhase, runProgram, runSession, restoreExecution } from "./run.mjs";
import { readState, writeState } from "./checkpoint.mjs";

function fail(error) {
  const message = error instanceof CellError ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const voiceScript = `
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

public class OpenVoice {
  const int Rate = 44100;
  const int Chunk = 441;
  [StructLayout(LayoutKind.Sequential)]
  struct WAVEFORMATEX {
    public short wFormatTag; public short nChannels; public int nSamplesPerSec;
    public int nAvgBytesPerSec; public short nBlockAlign; public short wBitsPerSample; public short cbSize;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct WAVEHDR {
    public IntPtr lpData; public int dwBufferLength; public int dwBytesRecorded; public IntPtr dwUser;
    public int dwFlags; public int dwLoops; public IntPtr lpNext; public IntPtr reserved;
  }
  [DllImport("winmm.dll")] static extern int waveOutOpen(out IntPtr h, int device, ref WAVEFORMATEX fmt, IntPtr cb, IntPtr inst, int flags);
  [DllImport("winmm.dll")] static extern int waveOutPrepareHeader(IntPtr h, IntPtr hdr, int size);
  [DllImport("winmm.dll")] static extern int waveOutWrite(IntPtr h, IntPtr hdr, int size);
  [DllImport("winmm.dll")] static extern int waveOutUnprepareHeader(IntPtr h, IntPtr hdr, int size);
  [DllImport("winmm.dll")] static extern int waveOutClose(IntPtr h);
  [DllImport("winmm.dll")] static extern int waveOutReset(IntPtr h);
  static IntPtr wave;
  static int flagOffset;
  static bool alive = true;
  static readonly object Gate = new object();
  class Part { public float Target; public float Heard; public double Phase; public int Ramp; }
  static readonly Dictionary<string, Part> parts = new Dictionary<string, Part>();
  class Slot { public byte[] Pcm; public GCHandle Pin; public IntPtr Header; public bool Used; }
  public static void Start() {
    var fmt = new WAVEFORMATEX();
    fmt.wFormatTag = 1; fmt.nChannels = 1; fmt.nSamplesPerSec = Rate;
    fmt.wBitsPerSample = 16; fmt.nBlockAlign = 2; fmt.nAvgBytesPerSec = Rate * 2;
    waveOutOpen(out wave, -1, ref fmt, IntPtr.Zero, IntPtr.Zero, 0);
    flagOffset = (int)Marshal.OffsetOf(typeof(WAVEHDR), "dwFlags");
    new Thread(Pump) { IsBackground = true }.Start();
  }
  public static void Set(string id, double hz) {
    lock (Gate) {
      Part part;
      if (!parts.TryGetValue(id, out part)) { part = new Part(); parts[id] = part; }
      part.Target = (float)hz;
      part.Ramp = Rate / 100;
    }
  }
  public static void Stop() { alive = false; Thread.Sleep(30); waveOutReset(wave); waveOutClose(wave); }
  static void Pump() {
    var slots = new Slot[4];
    int next = 0;
    while (alive) {
      var slot = slots[next];
      if (slot != null && slot.Used && (Marshal.ReadInt32(slot.Header, flagOffset) & 1) == 0) { Thread.Sleep(1); continue; }
      if (slot != null && slot.Used) Release(slot);
      slot = new Slot();
      slot.Pcm = new byte[Chunk * 2];
      Fill(slot.Pcm);
      slot.Pin = GCHandle.Alloc(slot.Pcm, GCHandleType.Pinned);
      var hdr = new WAVEHDR();
      hdr.lpData = slot.Pin.AddrOfPinnedObject();
      hdr.dwBufferLength = slot.Pcm.Length;
      int size = Marshal.SizeOf(typeof(WAVEHDR));
      slot.Header = Marshal.AllocHGlobal(size);
      Marshal.StructureToPtr(hdr, slot.Header, false);
      waveOutPrepareHeader(wave, slot.Header, size);
      waveOutWrite(wave, slot.Header, size);
      slot.Used = true;
      slots[next] = slot;
      next = (next + 1) % slots.Length;
    }
  }
  static void Fill(byte[] pcm) {
    Part[] current;
    lock (Gate) {
      current = new Part[parts.Count];
      parts.Values.CopyTo(current, 0);
    }
    int samples = pcm.Length / 2;
    for (int i = 0; i < samples; i++) {
      double mixed = 0;
      int active = 0;
      foreach (var part in current) {
        float to = part.Target;
        float hz = to;
        if (part.Ramp > 0) {
          hz = part.Heard + (to - part.Heard) * (1f - part.Ramp / (float)(Rate / 100));
          part.Ramp--;
          if (part.Ramp == 0) part.Heard = to;
        } else part.Heard = to;
        if (hz >= 1f) {
          part.Phase += 2 * Math.PI * hz / Rate;
          if (part.Phase > 2 * Math.PI) part.Phase -= 2 * Math.PI;
          mixed += Math.Sin(part.Phase);
          active++;
        }
      }
      if (active > 0) mixed /= active;
      short sample = (short)(mixed * 12000);
      pcm[i * 2] = (byte)(sample & 0xff);
      pcm[i * 2 + 1] = (byte)((sample >> 8) & 0xff);
    }
  }
  static void Release(Slot slot) {
    int size = Marshal.SizeOf(typeof(WAVEHDR));
    waveOutUnprepareHeader(wave, slot.Header, size);
    Marshal.FreeHGlobal(slot.Header);
    if (slot.Pin.IsAllocated) slot.Pin.Free();
    slot.Used = false;
  }
}
"@
[OpenVoice]::Start()
$reader = [System.IO.StreamReader]::new([Console]::OpenStandardInput())
while ($null -ne ($line = $reader.ReadLine())) {
  if ($line -eq '') { break }
  $p = $line.Split(' ')
  if ($p[0] -eq 'F') { [OpenVoice]::Set($p[1], [double]$p[2]) }
  elseif ($p[0] -eq 'C') { [OpenVoice]::Set($p[1], 0) }
  [Console]::Out.WriteLine('ok')
  [Console]::Out.Flush()
}
[OpenVoice]::Stop()
`;

function openVoice() {
  const scriptPath = path.join(process.env.TEMP ?? ".", "cell-voice.ps1");
  fs.writeFileSync(scriptPath, voiceScript);
  const child = spawn("powershell.exe", ["-NoProfile", "-File", scriptPath], { stdio: ["pipe", "pipe", "pipe"] });
  let buffer = "";
  const pending = [];
  let tail = Promise.resolve();
  child.stderr.on("data", (chunk) => process.stderr.write(chunk));
  child.stdout.on("data", (chunk) => {
    buffer += chunk.toString();
    let nl;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      buffer = buffer.slice(nl + 1);
      const resolve = pending.shift();
      if (resolve) resolve();
    }
  });
  child.on("exit", () => {
    while (pending.length) pending.shift()();
  });
  return {
    command(command) {
      const job = tail.then(() => new Promise((resolve) => {
        pending.push(resolve);
        child.stdin.write(`${command}\n`);
      }));
      tail = job.then(() => {}, () => {});
      return job;
    },
    close() {
      child.stdin.end();
    },
  };
}

let voice = null;

async function audio(command) {
  voice ??= openVoice();
  await voice.command(command);
}

async function executeInstruction(instruction, line, stimulus, signal) {
  if (instruction.function === "SOUND") await audio(`F ${line} ${instruction.hz}`);
  else if (instruction.function === "CLOSE") await audio(`C ${line}`);
  else if (instruction.function === "DELAY") await sleep(Number(instruction.time), undefined, {signal});
  else if (instruction.function === "WRITE") process.stdout.write(`${stimulus ?? ""}\n`);
}

async function outputDevice(cell, line, stimulus) {
  if (stimulus?.type === "cell-number") stimulus = stimulus.value;
  if (cell.device === "VIDEO") process.stdout.write(`${stimulus?.type === "pixels" ? stimulus.text : stimulus ?? ""}\n`);
  if (cell.device === "PRINTER") process.stdout.write(`PRINTER ${stimulus ?? ""}\n`);
  if (cell.device === "AUDIO") {
    const channel = `${cell.name}:${line}`;
    if (stimulus === "OFF") await audio(`C ${channel}`);
    else {
      const hz = Number(stimulus);
      if (!Number.isFinite(hz) || hz <= 0) throw new CellError("frequenza AUDIO non valida");
      await audio(`F ${channel} ${hz}`);
    }
  }
}

function deviceEvents(args, saving = false) {
  const types = new Map([["--input", "NATURAL"], ["--keyboard", "KEYBOARD"], ["--mouse", "MOUSE"]]);
  const events = [];
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (value === undefined) throw new CellError("manca il valore per " + flag);
    if (saving && ["--after","--state"].includes(flag)) continue;
    if (flag === "--out" || flag === "--peer") continue;
    if (!types.has(flag)) throw new CellError("opzione sconosciuta: " + flag);
    events.push({ type: types.get(flag), value });
  }
  return events;
}

function argValues(args, flag) {
  const values = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === flag && index + 1 < args.length) values.push(args[index + 1]);
  }
  return values;
}

const [command, file, ...rest] = process.argv.slice(2);

try {
  if (command === "serve") {
    const config=JSON.parse(fs.readFileSync(file,"utf8"));
    if (config.peer) {
      const { servePeer }=await import("./peer.mjs");
      await servePeer(config);
    } else {
      const { serve }=await import("./service.mjs");
      await serve(config,{instruction:executeInstruction,output:outputDevice});
    }
  } else if (command === "resume") {
    const execution = restoreExecution(readState(file), {
      instruction:executeInstruction,output:outputDevice,events:deviceEvents(rest),
    });
    try {
      execution.thaw();
      await Promise.all([execution.receiveEvents(),execution.drain()]);
      await execution.drain();
    } finally { voice?.close(); }
  } else if (command === "save") {
    const destination = argValues(rest,"--state")[0];
    const after = Number(argValues(rest,"--after")[0] ?? 0);
    if (!destination || !Number.isSafeInteger(after) || after < 0 || after > 2147483647)
      throw new CellError("Uso: save programma.cell --state file --after millisecondi");
    if (path.resolve(destination)===path.resolve(file)) throw new CellError("Scegli un file di stato distinto dal sorgente");
    let saving;
    try {
      const running = runProgram(fs.readFileSync(file,"utf8"),argValues(rest,"--out")[0] ?? "build",undefined,{
        sourcePath:file,instruction:executeInstruction,output:outputDevice,events:deviceEvents(rest,true),
        onExecution(execution) {
          saving = sleep(after).then(()=>execution.freeze()).then(state=>writeState(destination,state));
        },
      });
      await Promise.all([running,saving]);
      console.log("Salvataggio",destination);
    } finally { voice?.close(); }
  } else if (command === "compile") {
    if (!file) fail(new CellError("manca il sorgente"));
    const outDir = argValues(rest, "--out")[0] ?? "build";
    const cells = compileSource(fs.readFileSync(file, "utf8"), { sourcePath: file });
    fs.mkdirSync(outDir, { recursive: true });
    for (const cell of cells) {
      const files = filesFor(cell);
      for (const [name, text] of Object.entries(files)) {
        fs.writeFileSync(path.join(outDir, name), text);
      }
      process.stdout.write(`${cell.name}\n`);
    }
  } else if (command === "storage") {
    const [input,destination]=rest;
    if (!file || rest.length!==2) throw new CellError("storage FILE.cell INPUT.txt OUTPUT.txt");
    const events=[];
    if (input!=="-") {
      const bytes=fs.readFileSync(input);
      if (bytes.length>16*1024*1024 || bytes.includes(0)) throw new CellError("Blocco UTF-8 non valido");
      events.push({type:"STORAGE_READ",value:stream(new TextDecoder("utf8",{fatal:true,ignoreBOM:true}).decode(bytes))});
    }
    const writes=[];
    await runProgram(fs.readFileSync(file,"utf8"),"build",undefined,{
      sourcePath:file,events,instruction:executeInstruction,
      output:(cell,line,value)=>cell.device==="STORAGE_WRITE" ? writes.push(value) : outputDevice(cell,line,value)
    });
    if (destination!=="-") {
      if (writes.length!==1 || typeof writes[0]!=="string" || writes[0].includes("\0")) throw new CellError("Storage richiede un solo STREAM");
      fs.writeFileSync(destination,writes[0],{flag:"wx",encoding:"utf8"});
    }
  } else if (command === "run") {
    if (!file) fail(new CellError("manca la cellula"));
    if (file.endsWith(".cell")) {
      const outDir = argValues(rest, "--out")[0] ?? "build";
      const source = fs.readFileSync(file, "utf8");
      const bridge = new Bridge();
      try {
        for (const id of argValues(rest, "--peer")) bridge.spawn(id);
        const result = await runProgram(source, outDir, undefined, {
          sourcePath: file,
          machine: { bridge },
          instruction: executeInstruction,
          output: outputDevice,
          events: deviceEvents(rest),
        });
        if (result.liveFitness) {
          const {plan,windows,remote}=result.liveFitness;
          console.error(`Live Fitness plan=${plan} windows=${windows} remote=${remote} coordinated=${result.liveFitness.coordinated} aborted=${result.liveFitness.aborted} recovered=${result.liveFitness.recovered??0}`);
        }
        if (result.networkFitness) {
          const {plan,tested,baseline:a,best:b}=result.networkFitness;
          console.error(`Network Fitness plan=${plan} tested=${tested} links=${a?.links??0}/${b?.links??0} waits=${a?.waits??0}/${b?.waits??0} steps=${a?.steps??0}/${b?.steps??0}`);
        }
        if (process.env.CELL_DREAM_REPORT) for (const cell of result.cells) {
          const m=cell.dreamStats;
          if (!m) continue;
          if (cell.memoizable) console.error(`Dream cell=${cell.cellIndex} checks=${m.checks} correct=${m.correct} anticipated=${m.anticipated} hits=${m.hits??0} computed=${m.computed??0}`);
          const e=m.evolution;
          if (e) console.error(`Fitness cell=${cell.cellIndex} tested=${e.tested} before=${e.before} after=${e.after} accepted=${Number(e.accepted)} cpu_us=${e.baseline?.cpu??0}/${e.best?.cpu??0} bytes=${e.baseline?.memory??0}/${e.best?.memory??0} fifo=${e.baseline?.fifo??0}/${e.best?.fifo??0} variants=${e.variants??0} backlog=${e.backlog??0} kernels=${e.kernels??0} barriers=${e.barriers??0}`);
        }
        process.stdout.write(`${formatLiving(result)}\n`);
      } finally {
        voice?.close();
        await bridge.close();
      }
    } else {
    const values = argValues(rest, "--input");
    const fase = argValues(rest, "--fase")[0];
    const known = fs.existsSync(path.dirname(path.resolve(file)))
      ? fs.readdirSync(path.dirname(path.resolve(file)))
          .filter((entry) => entry.endsWith(".CELL"))
          .map((entry) => entry.slice(0, -".CELL".length))
      : [];
    const cellText = fs.readFileSync(`${file}.CELL`, "utf8");
    const cexText = fs.readFileSync(`${file}.CEX`, "utf8");
    const backup = fs.existsSync(`${file}.CBK`) ? fs.readFileSync(`${file}.CBK`, "utf8") : "";
    const initialDream = dreamFromBackup(backup);
    if (values.length) {
      const cell = {
        name: path.basename(file),
        opcode: cexText.split(/\r?\n/).filter(Boolean),
        dream: initialDream,
        fitness: fitnessFromBackup(backup),
      };
      if (initialDream.length || cexText.split(/\r?\n/).some((line) => line.trim() === "ADD DREAM")) {
        process.stdout.write(`${formatSession(runSession(cell, values))}\n`);
      } else {
        for (const line of runCell(cellText, cexText, values, known)) process.stdout.write(`${line}\n`);
      }
    }
    if (fase) {
      const names = { clean: "Clean", clone: "Clone", mutation: "Mutation" };
      const phaseName = names[fase.toLowerCase()] ?? fase;
      const cell = {
        name: path.basename(file),
        opcode: cexText.split(/\r?\n/).filter(Boolean),
        fitness: fitnessFromBackup(backup),
      };
      process.stdout.write(`${formatPhase(runPhase(cell, phaseName))}\n`);
    }
    if (!values.length && !fase) {
      const lines = runCell(cellText, cexText, [], known);
      if (!lines.length) fail(new CellError("manca l'input"));
      for (const line of lines) process.stdout.write(`${line}\n`);
    }
    }
  } else {
    fail(new CellError("uso: compile <sorgente> --out <cartella> | run <cellula> --input <valore> | save <sorgente> --state <file> --after <ms> | resume <file> | serve <config.json>"));
  }
} catch (error) {
  fail(error);
}
