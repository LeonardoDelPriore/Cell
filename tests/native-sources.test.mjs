import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runProgram } from "../src/cellc/run.mjs";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFileSync(path.join(root, file), "utf8");

for (const [name, expected] of Object.entries(JSON.parse(read("native/expected.json")))) {
  test("Node executes the native source " + name, async t => {
    const dir = mkdtempSync(path.join(tmpdir(), "cell-shared-"));
    t.after(() => rmSync(dir, {recursive:true, force:true}));
    const frames = [];
    await runProgram(read("native/examples/" + name + ".cell"), dir, undefined, {
      signal: AbortSignal.timeout(6000),
      output(cell, channel, frame) {
        if (cell.device === "VIDEO") frames.push(frame.text);
      },
    });
    assert.deepEqual(frames, expected);
  });
}
