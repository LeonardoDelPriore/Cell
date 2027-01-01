import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runProgram } from "../src/cellc/run.mjs";

import { MACHINE_VERSION } from "../src/cellc/version.mjs";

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
  for (const file of [...guides, "CHANGELOG.md", "docs/guida.md", "docs/kernel.md", "docs/genome-0.4.md", "docs/bridge-0.4.md", "docs/device-0.4.md", "docs/release-0.4.md", "native/README.md", "docs/monitor.md", "docs/recovery.md", "public-monitor/README.md", "docs/runtime.md", "CONTRIBUTING.md", "SECURITY.md"]) {
    const markdown = read(file).replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "");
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

test("source release metadata agrees with the Machine", () => {
  assert.equal(MACHINE_VERSION, "0.4.0-beta.1");
  assert.ok(read("native/cell.h").includes('#define CELL_VERSION "' + MACHINE_VERSION + '"'));
  assert.ok(read("native/QUICKSTART.md").includes(MACHINE_VERSION));
  assert.ok(read("CITATION.cff").split("\n").includes('version: "' + MACHINE_VERSION + '"'));
  for (const file of [...guides, "CHANGELOG.md", "docs/release-0.4.md", "docs!syntax.md", "docs/kernel.md", "docs/guida.md"]) {
    assert.ok(read(file).includes(MACHINE_VERSION), file);
  }
});

for (const [file, expected] of [
  ["docs/kernel.md", [["0", "256"]]],
  ["docs/guida.md", [["17", "42"], ["42"]]],
]) {
  test(file + " programs emit the documented video frames", async t => {
    const programs = [...read(file).matchAll(/\x60{3}cell\n([\s\S]*?)\n\x60{3}/g)];
    assert.equal(programs.length, expected.length);
    for (const [i, match] of programs.entries()) {
      const dir = mkdtempSync(path.join(tmpdir(), "cell-guide-"));
      t.after(() => rmSync(dir, {recursive:true, force:true}));
      const frames = [];
      await runProgram(match[1], dir, undefined, {
        signal: AbortSignal.timeout(6000),
        output(cell, channel, pixels) { frames.push([cell.device, pixels.text]); },
      });
      assert.deepEqual(frames, expected[i].map(value => ["VIDEO", value]), file + " #" + (i + 1));
    }
  });
}
