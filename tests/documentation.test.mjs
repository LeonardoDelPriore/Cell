import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runProgram } from "../src/cellc/run.mjs";

const root = path.resolve(import.meta.dirname, "..");
const guides = ["README.md", "README.it.md"];
const read = file => readFileSync(path.join(root, file), "utf8").replaceAll("\r", "");

test("the English and Italian introductions run the same Hello program", async t => {
  const sources = guides.map(file => read(file).match(/```text\n([\s\S]*?)\n```/)?.[1]);
  assert.ok(sources[0]);
  assert.equal(sources[0], sources[1]);
  assert.ok(read("examples/hello-cell.cell").includes(sources[0]));
  const dir = mkdtempSync(path.join(tmpdir(), "cell-docs-"));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const frames = [];
  await runProgram(sources[0], dir, undefined, {
    output(cell, channel, pixels) { frames.push([cell.device, pixels.text]); },
  });
  assert.deepEqual(frames, [["VIDEO", "Hello"]]);
});

test("local links in the public guides resolve with exact spelling", () => {
  for (const file of [...guides, "docs/runtime.md", "CONTRIBUTING.md", "SECURITY.md"]) {
    const markdown = read(file).replace(/```[\s\S]*?```/g, "");
    for (const [, href] of markdown.matchAll(/(?:\]\(|src=")([^)"\s]+)/g)) {
      if (/^(https?:|#)/.test(href)) continue;
      let dir = path.dirname(path.join(root, file));
      for (const name of decodeURIComponent(href.split("#")[0]).split("/")) {
        if (!name || name === ".") continue;
        if (name !== "..") assert.ok(readdirSync(dir).includes(name), file + " → " + href);
        dir = path.resolve(dir, name);
      }
    }
  }
});
