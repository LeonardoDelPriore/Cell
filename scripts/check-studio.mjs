// Optional UI smoke test. Requires Playwright, Edge and a running Studio.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({channel:"msedge", headless:true});
try {
  const page = await browser.newPage({viewport:{width:1440,height:940}});
  const errors = [];
  page.on("requestfailed", request => console.log(request.url(), request.failure()?.errorText));
  page.on("console", msg => {if(msg.type() === "error") console.log(msg.text());});
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(7500);
  const url = "http://127.0.0.1:" + (process.env.STUDIO_PORT ?? "4174") + "/";
  await page.goto(url);
  await page.locator("#status").filter({hasText:"hello-cell.cell pronto"}).waitFor();
  await page.selectOption("#example","somma.cell");
  await page.locator("#status").filter({hasText:"somma.cell pronto"}).waitFor();
  await page.click("#debug");
  await page.locator("#event-list .event").last().waitFor();
  await page.locator("#pixel-caption").filter({hasText:"22"}).waitFor();
  await page.click("#back");
  await page.click("#next");
  await page.locator("#nodes button").filter({hasText:"+"}).first().click();
  await page.click('[data-tab="bonds"]');
  const ports = await page.innerText("#inspection");
  assert.match(ports, /INPUT\[2\]/);
  assert.match(ports, /OUTPUT\[1\]\s+RasterizeText\s+0\s+22/);
  console.log(ports.slice(0,200));
  await page.selectOption("#example","bridge.cell");
  await page.locator("#status").filter({hasText:"bridge.cell pronto"}).waitFor();
  await page.click("#debug");
  await page.locator("#live-keyboard").waitFor();
  await page.locator("#live-keyboard").pressSequentially("+abc");
  await page.locator("#event-list .event").filter({hasText:"Clonazione"}).first().waitFor();
  await page.locator("#nodes button").filter({hasText:"Elabora#1"}).first().waitFor();
  await page.locator("#event-list .event").filter({hasText:"M2"}).first().waitFor();
  await page.locator("#event-list .event").filter({hasText:"KEYBOARD → Elabora#1"}).first().waitFor();
  console.log(await page.innerText("#counts"));
  await page.locator("#event-list .event").filter({hasText:"M2Elabora#1 · IF INPUT"}).first().waitFor();
  await page.getByRole("button",{name:"Scollega M2"}).click();
  await page.getByRole("button",{name:"Connetti M2"}).waitFor();
  const remoteSteps = page.locator("#event-list .event").filter({hasText:"M2Elabora#1 · IF INPUT"});
  const before = await remoteSteps.count();
  const returns = page.locator("#event-list .event").filter({hasText:"M2 → local"});
  const previous = await returns.count();
  // Assignment is weighted by measured load. Never assume a fixed rotation.
  async function sendUntil(events, count) {
    for (let i=0; i<10 && await events.count() <= count; i++) {
      await page.locator("#live-keyboard").pressSequentially("abcd", {delay:30});
    }
    await events.nth(count).waitFor();
  }
  await sendUntil(returns, previous);
  assert.equal(await remoteSteps.count(), before);
  await page.getByRole("button",{name:"Connetti M2"}).click();
  await page.getByRole("button",{name:"Scollega M2"}).waitFor();
  const observer = await browser.newPage({viewport:{width:1440,height:940}});
  observer.setDefaultTimeout(7500);
  observer.on("pageerror", error => errors.push(error.message));
  await observer.goto(url);
  await observer.locator("#status").filter({hasText:"hello-cell.cell pronto"}).waitFor();
  await observer.getByRole("button",{name:"Osserva"}).first().click();
  await observer.locator("#nodes button").filter({hasText:"Elabora#1"}).first().waitFor();
  await sendUntil(remoteSteps, before);
  await observer.locator("#event-list .event").filter({hasText:"KEYBOARD"}).first().waitFor();
  await remoteSteps.nth(before).waitFor();
  await observer.getByRole("button",{name:"Scollega debugger"}).click();
  await page.locator("#live-keyboard").pressSequentially("Z");
  await page.locator("#event-list .event").filter({hasText:"KEYBOARDZ"}).first().waitFor();
  assert.deepEqual(errors, []);
  if (process.argv[2]) await page.screenshot({path:process.argv[2]});
  await page.click("#end");
  await page.click("#run");
  await page.locator("#live-keyboard").waitFor();
  await observer.reload();
  await observer.locator("#status").filter({hasText:"hello-cell.cell pronto"}).waitFor();
  await observer.getByRole("button",{name:"Osserva"}).first().click();
  await observer.locator("#nodes button").filter({hasText:"Elabora"}).first().waitFor();
  await page.locator("#live-keyboard").pressSequentially("+");
  await sendUntil(observer.locator("#event-list .event").filter({hasText:"M2Elabora#1 · IF INPUT"}), 0);
  await page.click("#end");
  await page.locator("#run:enabled").waitFor();
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
