import fs from "node:fs";
import path from "node:path";
import { CellError, compileSource, dreamFromBackup, fitnessFromBackup, filesFor } from "./compile.mjs";
import { formatPhase, formatSession, runCell, runPhase, runSession } from "./run.mjs";

function fail(error) {
  const message = error instanceof CellError ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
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
  if (command === "compile") {
    if (!file) fail(new CellError("manca il sorgente"));
    const outDir = argValues(rest, "--out")[0] ?? "build";
    const cells = compileSource(fs.readFileSync(file, "utf8"));
    fs.mkdirSync(outDir, { recursive: true });
    for (const cell of cells) {
      const files = filesFor(cell);
      for (const [name, text] of Object.entries(files)) {
        fs.writeFileSync(path.join(outDir, name), text);
      }
      process.stdout.write(`${cell.name}\n`);
    }
  } else if (command === "run") {
    if (!file) fail(new CellError("manca la cellula"));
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
  } else {
    fail(new CellError("uso: compile <sorgente> --out <cartella> | run <cellula> --input <valore>"));
  }
} catch (error) {
  fail(error);
}
