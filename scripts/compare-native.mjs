// Run from the repository root. Node is needed for this comparison only.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runProgram } from "../src/cellc/run.mjs";

if (!process.argv[2]) throw Error("Usage: node scripts/compare-native.mjs PATH_TO_CELL04");
const cli = path.resolve(process.argv[2]);
const read = file => readFileSync(file, "utf8");
const expected = JSON.parse(read("tests/fixtures/core-0.3.json"));
const names = read("native/examples.txt").trim().split(/\s+/);
const extra = JSON.parse(read("native/expected.json"));
const dir = mkdtempSync(path.join(tmpdir(), "cell-compare-"));
try {
  for (const name of [...names, ...Object.keys(extra)]) {
    const source = path.resolve(extra[name] ? "native/examples" : "examples", name + ".cell");
    const binary = path.join(dir, name + ".cellg");
    const frames = [];
    await runProgram(read(source), path.join(dir, name), undefined, {
      signal: AbortSignal.timeout(15000),
      output(cell, channel, frame) {
        if (cell.device === "VIDEO") frames.push(frame.text);
      },
    });
    const options = { timeout: 15000, encoding: "utf8", windowsHide: true };
    execFileSync(cli, ["compile", source, binary], options);
    const output = execFileSync(cli, ["run", binary], { ...options, cwd: dir });
    const values = output ? output.replace(/\r?\n$/, "").split(/\r?\n/) : [];
    assert.deepEqual(frames, extra[name] ?? expected[name], name + " / Node");
    assert.deepEqual(values, frames, name + " / C vs Node");
    console.log("CHECKED", path.relative(".",source));
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
