// Browser test of the Listening Map editor (/c/<course>). The steps are the Listening Map project's own UI tests,
// run in its new home, plus saving, handing in, class comments, and grading against a small stand-in for the server.
// Run: npm run test:ui (set CHROMIUM_PATH if Playwright's own browser isn't installed). The real server side is
// covered by test/e2e.mjs in the e2e run.
import { createRequire } from "node:module";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
import { LISTEN_HASH, LISTEN_JS, LISTEN_SHELL } from "../src/gen/listen.js";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const { chromium } = createRequire(path.join(root, "package.json"))("playwright");
const shots = path.join(root, "dist", "listen-screens");
fs.mkdirSync(shots, { recursive: true });

// The stand-in server: one student, one free map at a time, one assignment, one graded map.
const db = { maps: {}, n: 0, calls: [], asg: { id: "G-1", title: "Map a song", intro: "Map the form.", window: "open", opensAt: 0, closesAt: 0, grading: "points", points: 10, classMap: "each", link: "" }, comments: [] };
const demoFile = () => ({ app: "listening-map", version: 1, meta: { title: "Peer map", composer: "", student: "", notes: "" }, source: { type: "file", name: "piece.mp3", duration: 80 }, grid: { on: false, bpm: 120, bpb: 4, offset: 0, snap: false }, tierNames: ["Phrases"], tiers: [[{ id: "p", start: 0, end: 80, label: "A", color: "teal", aux: false, elide: false, comment: "" }]], markers: [], instruments: [] });
const fns = {
  listenHome: () => ({ course: { name: "Test" }, role: "student", maps: Object.values(db.maps).filter((m) => !m.asg).map((m) => ({ id: m.id, title: JSON.parse(m.data).meta.title, updated: 1 })), assignments: [{ ...db.asg, map: "", started: false, handed: 0, graded: 0 }] }),
  listenSave: (x) => {
    if (x.id) { const m = db.maps[x.id]; if (m.rev !== x.rev) return { stale: true, rev: m.rev }; m.data = x.data; m.rev++; return { id: m.id, rev: m.rev, at: 1 }; }
    const id = "M-" + ++db.n; db.maps[id] = { id, rev: 1, data: x.data, asg: x.asg }; return { id, rev: 1, at: 1 };
  },
  listenOpen: (w) => {
    if (w.view) return { mode: "class", asg: db.asg, map: { id: w.view, title: "Peer map", data: demoFile(), handed: 1, published: false, name: "Pat Peer", own: false }, comments: db.comments.some((c) => c.mine) ? db.comments : [], hidden: db.comments.some((c) => c.mine) ? 0 : db.comments.length, canComment: true, grade: null };
    if (w.grade) return { mode: "grade", asg: db.asg, map: { id: w.grade, title: "Peer map", data: demoFile(), handed: 1, times: 1, name: "Pat Peer" }, onlyComments: false, peerComments: 2, comments: db.graded || [], linked: true, grade: db.grade || null, next: null, waiting: 0 };
    const m = w.map ? db.maps[w.map] : Object.values(db.maps).find((x) => x.asg === w.asg);
    return { mode: "edit", asg: w.asg ? db.asg : null, comments: [], grade: null, map: m ? { id: m.id, rev: m.rev, data: JSON.parse(m.data), handed: m.handed || 0, changed: !!m.handed && m.handed !== m.data } : null };
  },
  listenHandIn: (id) => { db.maps[id].handed = db.maps[id].data; return fns.listenOpen({ asg: db.maps[id].asg }); },
  listenComment: (id, t, body) => { db.comments.push({ id: "K-" + ++db.n, kind: "class", t, body, at: 1, mine: true, name: "Me" }); return fns.listenOpen({ view: id }); },
  listenGradeComment: (id, t, body) => { (db.graded ||= []).push({ id: "K-" + ++db.n, kind: "grade", t, body, at: 1, mine: true, name: "Teacher" }); return fns.listenOpen({ grade: id }); },
  sendFeedback: (b, i, note) => { db.note = note; return true; },
  listenGrade: (id, pts, note) => { db.grade = { score: Number(pts), max: 10, note, at: 2, again: false }; return { ...fns.listenOpen({ grade: id }), sent: "sent" }; },
};
const API = `window.LM_API = function (fn, args) { return fetch("/api/" + fn, { method: "POST", body: JSON.stringify(args) }).then(function (r) { return r.json(); }).then(function (j) { if (!j.ok) throw new Error(j.error); return j.v; }); };`;
const server = http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
      const fn = req.url.slice(5); db.calls.push(fn);
      try { res.end(JSON.stringify({ ok: true, v: fns[fn](...JSON.parse(b)) })); } catch (e) { res.end(JSON.stringify({ ok: false, error: e.message })); }
    });
    return;
  }
  if (req.url.includes("/app.js")) { res.setHeader("Content-Type", "text/javascript"); return res.end(LISTEN_JS); }
  res.setHeader("Content-Type", "text/html");
  res.end(req.url.startsWith("/c/test") ? LISTEN_SHELL.replace("<!--@@SCRIPTS@@-->", () => `<script>${API}</script><script src="/static/${LISTEN_HASH}/app.js"></script>`) : "<p>Listening Map</p>");
});
await new Promise((r) => server.listen(0, "localhost", r));
const url = `http://localhost:${server.address().port}/c/test`;
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
const step = async (name, fn) => { process.stdout.write("  " + name + " ... "); await fn(); console.log("ok"); };

async function open(hash = "#/ex/demo", opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, ...opts });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/fonts\.g|youtube|ERR_|net::|favicon|status of 400/.test(m.text())) errors.push(m.text()); });
  await page.goto(url + hash);
  await page.waitForFunction((ed) => ed ? typeof S === "object" && S && document.querySelector(".sp") : document.querySelector("#start .card, .sp"), /ex\//.test(hash));
  return page;
}
// The time under a screen x on the timeline, so zooming can be checked to keep the pointer's moment in place.
const timeAt = (page, x) => page.evaluate(x => (tl.scrollLeft + x - tl.getBoundingClientRect().left - gut()) / pps, x);
const frame = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

console.log("Listening Map UI test");
const page = await open();

await step("the Mozart example opens: three levels that cover the recording", async () => {
  const ep = await open("#/ex/k545");
  assert.match(await ep.evaluate(() => S.meta.title), /K\. 545/);
  assert.equal(await ep.evaluate(() => S.tiers.length), 3);
  assert.ok(await ep.evaluate(() => S.markers.some(m => m.label === "Recap in F")));
  assert.ok(await ep.evaluate(() => S.tiers.every(t => t[0].start === 0 && Math.abs(t[t.length - 1].end - dur()) < 1e-6 && t.every((b, i) => !i || Math.abs(b.start - t[i - 1].end) < 1e-6 && b.end > b.start))), "no gaps or overlaps");
  await ep.click("#bMenu");
  assert.deepEqual(await ep.locator("#exampleList .mi").allTextContents(), ["Demo track (generated)", "Mozart, Piano Sonata K. 545, I"]);
  await ep.click("[data-ex=demo]");
  await ep.waitForFunction(() => S.source.type === "demo");
  await ep.context().close();
});

await step("Ctrl + wheel zooms around the pointer (mouse wheel and Chrome trackpad pinch)", async () => {
  await page.click("#zFit");
  const box = await page.locator("#tl").boundingBox();
  const x = box.x + box.width * 0.6, y = box.y + 120;
  const p0 = await page.evaluate(() => pps), t0 = await timeAt(page, x);
  await page.mouse.move(x, y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await frame(page);
  const p1 = await page.evaluate(() => pps);
  assert.ok(p1 / p0 > 1.4 && p1 / p0 < 1.6, `one wheel notch should zoom about 1.5x, got ${p1 / p0}`);
  assert.ok(Math.abs((await timeAt(page, x)) - t0) < 0.05, "the moment under the pointer stays put");
  // A trackpad pinch: many small ctrl-wheel deltas in one frame are applied together.
  await page.evaluate(({ x, y }) => { for (let i = 0; i < 10; i++) tl.dispatchEvent(new WheelEvent("wheel", { deltaY: -4, ctrlKey: true, clientX: x, clientY: y, bubbles: true, cancelable: true })); }, { x, y });
  await frame(page);
  const p2 = await page.evaluate(() => pps);
  assert.ok(Math.abs(p2 / p1 - Math.exp(40 * 0.008)) < 0.01, `pinch steps should multiply, got ${p2 / p1}`);
  // Zooming out stops at the whole piece.
  await page.keyboard.down("Control");
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 100);
  await page.keyboard.up("Control");
  await frame(page);
  assert.ok(Math.abs((await page.evaluate(() => pps)) - (await page.evaluate(() => fitPps()))) < 1e-6, "zoom out stops at fit");
});

await step("the page itself doesn't zoom on Ctrl + wheel over the timeline", async () => {
  const prevented = await page.evaluate(() => { const e = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }); tl.dispatchEvent(e); return e.defaultPrevented; });
  assert.ok(prevented);
  await frame(page); // let the zoom it queued land before the next step measures
});

await step("Safari trackpad pinch (gesture events)", async () => {
  const box = await page.locator("#tl").boundingBox();
  const x = box.x + 300, p0 = await page.evaluate(() => pps), t0 = await timeAt(page, x);
  await page.evaluate(x => {
    const g = (type, scale) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.assign(e, { scale, clientX: x }); tl.dispatchEvent(e); };
    g("gesturestart", 1); g("gesturechange", 1.5); g("gesturechange", 2); g("gestureend", 2);
  }, x);
  await frame(page);
  const p1 = await page.evaluate(() => pps);
  assert.ok(Math.abs(p1 / p0 - 2) < 0.01, `gesture scale 2 should double the zoom, got ${p1 / p0}`);
  assert.ok(Math.abs((await timeAt(page, x)) - t0) < 0.05);
});

await step("Shift + wheel moves along the timeline", async () => {
  const s0 = await page.evaluate(() => tl.scrollLeft);
  await page.evaluate(() => tl.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, shiftKey: true, bubbles: true, cancelable: true })));
  assert.ok((await page.evaluate(() => tl.scrollLeft)) > s0);
});

await step("touchscreen two-finger pinch", async () => {
  const tp = await open("#/ex/demo", { hasTouch: true });
  await tp.click("#zFit");
  const box = await tp.locator("#tl").boundingBox();
  // Start on a block: tapping one selects it and redraws before the browser sends touchstart.
  const blk = await tp.locator(".sp").first().boundingBox();
  const cy = blk.y + blk.height / 2, p0 = await tp.evaluate(() => pps);
  const cdp = await tp.context().newCDPSession(tp);
  const pts = d => [{ x: box.x + 400 - d, y: cy, id: 1 }, { x: box.x + 400 + d, y: cy, id: 2 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(40) });
  for (const d of [50, 60, 70, 80]) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pts(d) }); await frame(tp); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const p1 = await tp.evaluate(() => pps);
  assert.ok(Math.abs(p1 / p0 - 2) < 0.05, `spreading fingers 80px to 160px should double the zoom, got ${p1 / p0}`);
  await tp.context().close();
});

await step("header: Settings menu holds import, export, and shortcuts", async () => {
  assert.equal(await page.locator("#bReport").count(), 0, "no separate text report");
  assert.equal(await page.isVisible("#menu"), false);
  await page.click("#bMenu");
  for (const id of ["#bImport", "#bExport", "#bKeys"]) assert.ok(await page.isVisible(id), id + " is in the menu");
  await page.click("#bKeys");
  assert.ok(await page.isVisible("#keysPop .keys"));
  await page.click("#keysClose");
  await page.click("#bMenu");
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible("#menu"), false, "Escape closes the menu");
  // Sources live in the transport; the piece and grid panel sits above it.
  assert.ok(await page.isVisible(".transport label[for=fAudio]"));
  assert.ok(await page.isVisible(".transport #bYT"));
  const order = await page.evaluate(() => [...document.querySelectorAll("#piece, .transport, #tl")].map(e => e.id || e.className));
  assert.deepEqual(order, ["piece", "transport", "tl"]);
  assert.ok(await page.isVisible("#gBpm"));
});

await step("label suggestions: Letters first (with w to z), then Recent; no symbols", async () => {
  await page.click(".sp");
  assert.equal(await page.textContent("#insp .chipgroup .eyebrow"), "Letters");
  for (const w of ["w", "x", "y", "z", "W", "Z"]) assert.equal(await page.locator(`#insp .chip[data-w="${w}"]`).count(), 1, w);
  assert.equal(await page.locator("#insp .chip.sym").count(), 0);
  await page.click('#insp .chip[data-w="Bridge"]');
  assert.equal(await page.evaluate(() => selSpans()[0].label), "Bridge");
  const heads = await page.locator("#insp .chipgroup .eyebrow").allTextContents();
  assert.deepEqual(heads.slice(0, 2), ["Letters", "Recent"]);
  assert.equal(await page.locator('#insp .chipgroup .chips').nth(1).locator('.chip[data-w="Bridge"]').count(), 1);
  await page.keyboard.press("Control+z");
});

await step("each block and instrument entry takes its own texture; instruments start solid", async () => {
  assert.equal(await page.evaluate(() => S.instruments.every(i => !i.texture)), true);
  await page.click('.lab[data-k="instlab"]');
  assert.equal(await page.locator('#insp [data-act="texture"]').count(), 0, "textures belong to entries, not the whole instrument");
  const first = page.locator(".is").first();
  const { inst, id } = await first.evaluate(e => ({ inst: e.dataset.inst, id: e.dataset.id }));
  await first.click();
  await page.click('#insp .istyle [data-act="texture"][data-t="crosshatch"]');
  assert.equal(await page.evaluate(({ inst, id }) => S.instruments.find(i => i.id === inst).spans.find(s => s.id === id).texture, { inst, id }), "crosshatch");
  assert.ok(await page.locator(`.is.tx-crosshatch[data-id="${id}"]`).count() === 1);
  const sp = page.locator(".sp").nth(1);
  await sp.click();
  await page.click('#insp .istyle [data-act="texture"][data-t="dashes"]');
  assert.equal(await page.evaluate(() => selSpans()[0].texture), "dashes");
  assert.ok(await page.locator(".sp.tx-dashes.sel").count() === 1);
  await page.keyboard.press("Escape");
});

await step("markers take their own color", async () => {
  await page.click(".mk .mk-g");
  await page.click('#insp .istyle [data-act="color"][data-c="green"]');
  const id = await page.evaluate(() => sel.id);
  assert.equal(await page.evaluate(id => S.markers.find(m => m.id === id).color, id), "green");
  const bg = await page.evaluate(id => getComputedStyle(document.querySelector(`.mk[data-id="${id}"] .mk-g`)).backgroundColor, id);
  const green = await page.evaluate(() => { const d = document.createElement("i"); d.style.color = "var(--c-green)"; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; });
  assert.equal(bg, green);
  await page.click('#insp .istyle [data-act="color"][data-c=""]');
  assert.equal(await page.evaluate(id => "color" in S.markers.find(m => m.id === id), id), false);
  await page.keyboard.press("Escape");
});

const seekTo = (pg, t) => pg.evaluate(t => { P.seek(t); }, t);
await page.waitForFunction(() => P.kind === "audio" && P.audio.readyState >= 1, null, { timeout: 20000 });

await step("undo with Ctrl/⌘ + Z, also from an untouched text box", async () => {
  const before = await page.evaluate(() => S.tiers[0][1].label);
  await page.locator('.sp[data-tier="0"]').nth(1).click();
  await page.click('#insp .chip[data-w="D"]');
  assert.equal(await page.evaluate(() => S.tiers[0][1].label), "D");
  await page.click("#iLabel");
  await page.keyboard.press("Control+z");
  assert.equal(await page.evaluate(() => S.tiers[0][1].label), before);
  await page.keyboard.press("Escape");
});

await step("J joins neighboring blocks selected with Shift + click", async () => {
  const n = await page.evaluate(() => S.tiers[0].length);
  await page.locator('.sp[data-tier="0"]').nth(1).click();
  await page.locator('.sp[data-tier="0"]').nth(2).click({ modifiers: ["Shift"] });
  await page.keyboard.press("j");
  assert.equal(await page.evaluate(() => S.tiers[0].length), n - 1);
  await page.keyboard.press("Control+z");
  assert.equal(await page.evaluate(() => S.tiers[0].length), n);
  await page.keyboard.press("Escape");
});

await step("number keys pick an instrument; E and X mark entries at the playhead; S splits it", async () => {
  await page.keyboard.press("4"); // Lead: plays 24-40 and 56-72
  assert.equal(await page.evaluate(() => laneFocus === "inst" && S.instruments.find(i => i.id === activeInst).name), "Lead");
  const lead = () => page.evaluate(() => S.instruments.find(i => i.name === "Lead").spans.map(s => [s.start, s.end]));
  await seekTo(page, 44); await page.keyboard.press("e");
  assert.deepEqual((await lead())[1], [44, 56]);
  await seekTo(page, 50); await page.keyboard.press("x");
  assert.deepEqual((await lead())[1], [44, 50]);
  await page.keyboard.press("4");
  await seekTo(page, 30); await page.keyboard.press("s");
  assert.deepEqual((await lead()).slice(0, 2), [[24, 30], [30, 40]], "S splits the instrument entry, not a level");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Control+z");
  assert.equal((await lead()).length, 2);
  await page.locator('.sp[data-tier="0"]').first().click();
  await seekTo(page, 4); await page.keyboard.press("s");
  assert.equal(await page.evaluate(() => S.tiers[0][0].end), 4, "after a block is selected, S splits its section lane again");
  await frame(page);
  assert.notEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), "iLabel", "splitting leaves the cursor where it was");
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
});

await step("section lanes and tracks reorder; Audio's label adds a section lane or a track", async () => {
  assert.match(await page.textContent('.audiolab [data-k="addlevel"]'), /Section/);
  assert.match(await page.textContent('.audiolab [data-k="addinst"]'), /Track/);
  const names = () => page.evaluate(() => S.instruments.map(i => i.name).join(","));
  const first = await names();
  await page.click('.lab[data-k="instlab"]');
  await page.click('.lab[data-k="instlab"].sel [data-k="mv"][data-dir="1"]');
  assert.equal(await names(), first.split(",").slice(1, 2).concat(first.split(",")[0], first.split(",").slice(2)).join(","));
  await page.keyboard.press("Control+z");
  const tiers = await page.evaluate(() => S.tierNames.join(","));
  await page.click('.lab[data-k="tierlab"][data-tier="0"]');
  await page.click('#insp [data-act="mvup"]');
  assert.equal(await page.evaluate(() => S.tierNames.join(",")), tiers.split(",").reverse().join(","));
  await page.keyboard.press("Control+z");
  assert.equal(await page.locator(".r-add").count(), 0);
  const [nt, ni] = await page.evaluate(() => [S.tiers.length, S.instruments.length]);
  await page.click('.audiolab [data-k="addlevel"]');
  await page.keyboard.press("Escape");
  await page.click('.audiolab [data-k="addinst"]');
  await page.keyboard.press("Escape");
  assert.deepEqual(await page.evaluate(() => [S.tiers.length, S.instruments.length]), [nt + 1, ni + 1]);
  await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
  await page.keyboard.press("Escape");
});

await step("a block can add a second label at its right end", async () => {
  await page.locator('.sp[data-tier="1"]').first().click();
  const left = await page.inputValue("#iLabel");
  assert.equal(await page.locator("#iLabelEnd").count(), 0);
  await page.check("#iAlign");
  await page.fill("#iLabelEnd", "Pre-chorus");
  await page.keyboard.press("Tab");
  const b = page.locator('.sp[data-tier="1"]').first();
  assert.equal(await b.locator(".sp-l").textContent(), left, "the left label stays");
  assert.equal(await b.locator(".sp-r").textContent(), "Pre-chorus");
  await page.uncheck("#iAlign");
  assert.equal(await b.locator(".sp-r").count(), 0);
  // An older analysis with its one label at the right end opens with that label in the right-end box.
  const moved = await page.evaluate(() => { const d = JSON.parse(JSON.stringify(S)); Object.assign(d.tiers[1][0], {align: 'right', label: 'Old'}); delete d.tiers[1][0].labelEnd; openAnalysis(d, 'old'); return [S.tiers[1][0].label, S.tiers[1][0].labelEnd]; });
  assert.deepEqual(moved, ["", "Old"]);
  await page.evaluate(() => openExample("demo"));
});

await step("comments filter by section lane, markers, and instrument, with titles in pills", async () => {
  await page.click('#cmFilters [data-cmf="mk"]');
  const heads = await page.locator("#comments .cm .meta").allTextContents();
  assert.ok(heads.length > 0 && heads.every(h => /^Marker/.test(h)), "only marker comments");
  await page.click('#cmFilters [data-cmf="t1"]');
  assert.ok((await page.locator("#comments .cm .meta").allTextContents()).some(h => /^Sections/.test(h)));
  await page.click('#cmFilters [data-cmf=""]');
  assert.equal(await page.locator("[data-cmstyle]").count(), 0, "no dots or pills choice");
  assert.ok(await page.locator("#comments .cmpill").count() > 3);
});

await step("Present shows the commentary at the playhead under the timeline", async () => {
  assert.equal(await page.isVisible("#live"), false, "hidden while editing");
  await page.check("#present");
  assert.ok(await page.isVisible("#live"));
  const want = await page.evaluate(() => { const c = liveCards(10); return {sec: c.sec.map(o => o.body), inst: c.inst.map(o => o.body)}; });
  assert.ok(want.sec.length > 0, "the demo has section commentary at 0:10");
  await seekTo(page, 10); await frame(page);
  assert.deepEqual(await page.locator("#liveSec .live-b").allTextContents(), want.sec);
  assert.deepEqual(await page.locator("#liveInst .live-b").allTextContents(), want.inst);
  const size = sel => page.$eval(sel, e => getComputedStyle(e).fontSize);
  assert.equal(await size("#liveSec"), await size("#liveInst"), "both rows read at one size");
  assert.ok(parseFloat(await size("#liveSec")) >= 18, "large enough for the room");
  await page.click('#cmFilters [data-cmf="mk"]');
  assert.equal(await page.locator("#liveSec .live-card:not(.mk)").count(), 0, "the comment filters apply");
  await page.click('#cmFilters [data-cmf=""]');
  await page.screenshot({ path: path.join(shots, "present-commentary.png") });
  await page.uncheck("#present");
  await page.evaluate(() => document.activeElement.blur());
});

await step("F fades the sound out, stops, and puts the volume back", async () => {
  await page.evaluate(() => { P.audio.volume = 0.8; P.play(); });
  await page.waitForFunction(() => P.playing());
  await page.evaluate(() => { P.fadeOut(0.4); });
  assert.equal(await page.getAttribute("#bFade", "aria-pressed"), "true");
  await page.waitForTimeout(150);
  assert.ok(await page.evaluate(() => P.audio.volume < 0.8), "the volume drops");
  await page.waitForFunction(() => !P.fading);
  assert.deepEqual(await page.evaluate(() => [P.playing(), P.audio.volume]), [false, 0.8]);
  // Pressing F again during a fade cancels it at full volume.
  await page.evaluate(() => P.play()); await page.waitForFunction(() => P.playing());
  await page.keyboard.press("f"); await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => P.fading && P.audio.volume < 0.8), "F starts a fade");
  await page.keyboard.press("f");
  assert.deepEqual(await page.evaluate(() => [P.playing(), P.audio.volume, !!P.fading]), [true, 0.8, false]);
  await page.evaluate(() => P.pause());
});

await step("C shows a big clock for the room", async () => {
  await page.keyboard.press("c");
  assert.ok(await page.isVisible("#bigClock"));
  await seekTo(page, 65.4); await frame(page);
  assert.equal(await page.textContent("#bcTime"), "1:05.4");
  await page.keyboard.press("c");
  assert.equal(await page.isVisible("#bigClock"), false);
});

await step("export downloads the analysis", async () => {
  await page.click("#bMenu");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#bExport")]);
  assert.match(dl.suggestedFilename(), /\.listening-map\.json$/);
});

await step("every theme applies, in light and dark", async () => {
  const looks = await page.evaluate(() => lookChoices().map(l => l.id));
  await page.click("#bMenu");
  await page.click("#bLook");
  assert.equal(await page.isVisible("#menu"), false, "picking a menu item closes the menu");
  const seen = new Set();
  for (const id of looks) {
    for (const mode of ["light", "dark"]) {
      await page.click(`#lookPop [data-mode="${mode}"]`);
      await page.click(`.lookcard[data-look="${id}"]`);
      const got = await page.evaluate(() => ({ skin: document.documentElement.dataset.skin, theme: document.documentElement.dataset.theme,
        bg: getComputedStyle(document.body).backgroundColor, acc: getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() }));
      assert.equal(got.skin, id); assert.equal(got.theme, mode);
      seen.add(got.bg + got.acc);
      await page.screenshot({ path: path.join(shots, `editor-${id}-${mode}.png`), fullPage: true });
    }
  }
  assert.equal(seen.size, looks.length * 2, "each theme and mode looks different");
  await page.click('#lookPop [data-mode="system"]');
  assert.equal(await page.evaluate(() => localStorage.getItem("listeningmap.mode")), null);
});

await step("the chosen theme is remembered on reload", async () => {
  await page.click('.lookcard[data-look="studio"]');
  await page.reload();
  await page.waitForFunction(() => typeof S === "object" && S);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.skin), "studio");
});

// A map file made by the old tool, with fields this page has never heard of.
const oldMap = { ...demoFile(), meta: { title: "Old tool map", composer: "Someone", student: "", notes: "Notes" }, tierNames: ["Phrases", "Sections"],
  tiers: [[{ id: "a", start: 0, end: 30, label: "a", color: "teal", aux: false, elide: false, comment: "First" }, { id: "b", start: 30, end: 80, label: "b", color: "rose", texture: "dots", aux: true, elide: true, comment: "" }], [{ id: "c", start: 0, end: 80, label: "Verse", labelEnd: "to chorus", align: "right", color: "sky", aux: false, elide: false, comment: "" }]],
  markers: [{ id: "m", time: 12, label: "PAC", kind: "cadence", color: "green", comment: "x" }], instruments: [{ id: "i", name: "Bass", color: "blue", spans: [{ id: "s", start: 5, end: 20, comment: "" }] }], extra: { keep: 1 } };
await step("a map file from the old tool opens unchanged and saves to the account", async () => {
  const p = await open("#/");
  await p.screenshot({ path: path.join(shots, "start.png"), fullPage: true });
  await p.setInputFiles("#fOpen", { name: "old.listening-map.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(oldMap)) });
  await p.waitForFunction(() => document.querySelector("#saveState").textContent === "Saved", null, { timeout: 8000 });
  const m = Object.values(db.maps)[0];
  assert.deepEqual(JSON.parse(m.data), oldMap);
  assert.match(await p.evaluate(() => location.hash), new RegExp("#/m/" + m.id));
  // An edit saves by itself, and the map opens again as it was left.
  await p.locator('.sp[data-tier="0"]').first().click();
  await p.fill("#iLabel", "antecedent");
  await p.waitForFunction(() => document.querySelector("#saveState").textContent === "Saved" && !dirty(), null, { timeout: 8000 });
  assert.equal(JSON.parse(m.data).tiers[0][0].label, "antecedent");
  await p.reload(); await p.waitForSelector(".sp");
  assert.equal(await p.evaluate(() => S.tiers[0][0].label), "antecedent");
  // A newer copy saved somewhere else is never overwritten.
  m.rev++;
  await p.locator('.sp[data-tier="0"]').first().click();
  await p.fill("#iLabel", "mine");
  await p.waitForSelector("#stReload", { timeout: 8000 });
  assert.equal(JSON.parse(m.data).tiers[0][0].label, "antecedent");
  await p.context().close();
});

await step("a different recording starts a new map without replacing the first", async () => {
  const m = Object.values(db.maps)[0], before = m.data;
  const p = await open("#/m/" + m.id);
  await p.evaluate(() => startNew({ type: "file", name: "another.mp3", duration: 80 }));
  await p.evaluate(() => saveNow());
  assert.equal(m.data, before);
  assert.equal(Object.keys(db.maps).length, 2);
  await p.context().close();
});

await step("an example never saves", async () => {
  const n = db.calls.filter((c) => c === "listenSave").length, p = await open("#/ex/demo");
  await p.locator(".sp").first().click(); await p.fill("#iLabel", "zzz"); await p.waitForTimeout(3000);
  assert.equal(db.calls.filter((c) => c === "listenSave").length, n);
  await p.context().close();
});

await step("links: what each site's address becomes, and what is refused", async () => {
  const got = await page.evaluate(() => ["https:\/\/youtu.be/I_AX4R-d29o", "https:\/\/open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT?si=x", "https:\/\/soundcloud.com/someone/a-track?utm=1", "https:\/\/x.org/a%20b.mp3", "https:\/\/open.spotify.com/album/4cOdK2wGLETKBW3PvgPWqT", "http:\/\/x.org/a.mp3", "https:\/\/music.apple.com/us/album/1", "javascript:alert(1)"].map(readLink));
  assert.deepEqual(got, [{ type: "youtube", youtubeId: "I_AX4R-d29o" }, { type: "spotify", uri: "spotify:track:4cOdK2wGLETKBW3PvgPWqT" }, { type: "soundcloud", url: "https:\/\/soundcloud.com/someone/a-track" }, { type: "link", url: "https:\/\/x.org/a%20b.mp3" }, null, null, null, null]);
});

await step("a map begun on a Spotify preview grows to the whole track; a whole map keeps its length on a preview", async () => {
  const p = await open("#/ex/demo");
  const got = await p.evaluate(() => {
    S = blankState({ type: "spotify", uri: "spotify:track:x", name: "x", duration: 29.7 }); splitTier(0, 10);
    fitLength(200); const grown = [S.source.duration, S.tiers[0][0].end, S.tiers[0][1].end];
    fitLength(29.7); return [...grown, S.source.duration, /preview/.test(document.querySelector("#banner").textContent)];
  });
  assert.deepEqual(got, [200, 10, 200, 200, true]);
  await p.context().close();
});

await step("tapped beats: measures follow them, missed and double taps are repaired", async () => {
  const p = await open("#/ex/demo");
  const got = await p.evaluate(() => {
    const steady = beatAt(1);
    const fixed = tapsToBeats([1, 1.5, 1.55, 2, 3, 3.5, 4]);      // a double tap and a missed one
    S.grid.beats = [2, 2.5, 3, 3.5, 4, 5, 6, 7, 8]; S.grid.bpb = 4; // twice as slow from m. 2
    return { steady, fixed, bars: [mpos(2), mpos(3.9), mpos(4), mpos(6.2), mpos(8)], before: mpos(1), after: timeAt(12), back: [2, 2.7, 4.4, 7.9, 11].map((t) => +(timeAt(beatAt(t)) - t).toFixed(6)), snap: (S.grid.on = S.grid.snap = true, snapT(5.4)) };
  });
  assert.deepEqual(got, { steady: 2, fixed: [1, 1.5, 2, 2.5, 3, 3.5, 4], bars: ["m. 1 b. 1", "m. 1 b. 4", "m. 2 b. 1", "m. 2 b. 3", "m. 3 b. 1"], before: "pickup", after: 12, back: [0, 0, 0, 0, 0], snap: 5 });
  await p.context().close();
});

await step("tap along for real, then type chords and melody; the engine checks them", async () => {
  const p = await open("#/ex/demo");
  await p.waitForFunction(() => P.kind === "audio" && P.audio.readyState > 2, null, { timeout: 30000 });
  await p.evaluate(() => { S.harmony = undefined; delete S.grid.beats; S.grid.on = false; renderAll(); });
  assert.match(await p.textContent("#harmBody"), /set the measures first/);
  await p.click('#harm [data-h="tap"]');
  await p.waitForFunction(() => P.playing());
  for (let i = 0; i < 9; i++) { await p.keyboard.press("t"); await p.waitForTimeout(400); }
  assert.match(await p.textContent("#tapPos"), /m\. 3 b\. 1/);
  await p.click("#tapDone");
  const g = await p.evaluate(() => S.grid);
  assert.equal(g.beats.length, 9); assert.ok(g.bpm > 110 && g.bpm < 160, String(g.bpm));
  const box = (row, m) => `#harm .bar[data-m="${m}"] input[data-row="${row}"]`;
  await p.fill(box("chords", 1), "I V6/5"); await p.press(box("chords", 1), "Enter");
  assert.equal(await p.evaluate(() => document.activeElement.parentNode.dataset.m), "2");
  await p.keyboard.type("G: V7 VI");
  assert.match(await p.textContent("#harmInfo"), /VI isn't a chord in G major/);
  assert.equal(await p.getAttribute(box("chords", 2), "class"), "bad");
  await p.fill(box("chords", 2), "G: V7 I"); await p.fill(box("melody", 1), "E D"); await p.fill(box("melody", 2), "F# G");
  assert.match(await p.textContent("#harmInfo"), /F♯ is scale degree 7 in G major\. It is the third of V7/);
  assert.deepEqual(await p.$$eval(".hev", (x) => x.map((e) => e.textContent)), ["I", "V6/5", "G: V7", "I", "E", "D", "F♯", "G"]);
  await p.click('.hev[data-row="chords"] >> nth=1');
  assert.match(await p.textContent("#harmInfo"), /V6\/5 in C major is G7\/B/);
  await p.screenshot({ path: path.join(shots, "harmony.png"), fullPage: true });
  await p.focus("#bFade"); await p.keyboard.press("Control+z");
  assert.equal(await p.inputValue(box("melody", 2)), "");
  await p.check("#present"); assert.equal(await p.isVisible("#harm"), false); assert.ok(await p.$(".hev"));
  await p.context().close();
});

await step("an assignment: open a recording, edit, hand in", async () => {
  const p = await open("#/a/G-1");
  assert.match(await p.textContent("#asgCard"), /Map a song/);
  await p.evaluate(() => startNew({ type: "file", name: "piece.mp3", duration: 80 }));
  await p.evaluate(() => edit(() => { S.tiers[0][0].label = "Verse"; }));
  await p.click("#bHand");
  await p.waitForFunction(() => /Handed in/.test(document.querySelector("#asgCard").textContent));
  assert.equal(await p.textContent("#bHand"), "Hand in again");
  assert.equal(JSON.parse(Object.values(db.maps).find((m) => m.asg).handed).tiers[0][0].label, "Verse");
  await p.context().close();
});

await step("a classmate's map can't be edited; others' comments show after posting", async () => {
  db.comments.push({ id: "K-x", kind: "class", t: 40, body: "Nice cadence", at: 1, mine: false, name: "Ora Other" });
  const p = await open("#/v/M-9");
  assert.equal(await p.isVisible("#bSplit"), false);
  await p.keyboard.press("s");
  assert.equal(await p.evaluate(() => S.tiers[0].length), 1);
  assert.match(await p.textContent("#pins"), /1 comment from others/);
  assert.equal(await p.locator(".pin").count(), 0);
  await p.evaluate(() => P.seek(12.5));
  await p.fill("#pinText", "The bass enters here.");
  await p.evaluate(() => P.seek(50)); // the comment stays at the moment typing began
  await p.click("#pinForm [type=submit]");
  await p.waitForFunction(() => document.querySelectorAll(".pin").length === 2);
  assert.equal(db.comments.find((c) => c.mine).t, 12.5);
  await p.click('.pinlist li[data-id="K-x"] .pintime');
  assert.equal(await p.evaluate(() => P.t()), 40);
  await p.screenshot({ path: path.join(shots, "class-map.png"), fullPage: true });
  await p.context().close();
});

await step("grading: pinned comments, points, and the note", async () => {
  const p = await open("#/g/M-9");
  assert.equal(await p.textContent("#backLink"), "Grading");
  await p.fill("#gPts", "8.5"); await p.fill("#gNote", "Good ear.");
  await p.evaluate(() => P.seek(20));
  await p.fill("#pinText", "Listen again: is this an IAC?");
  await p.click("#pinForm [type=submit]");
  await p.waitForSelector(".pin.grade");
  assert.deepEqual([await p.inputValue("#gPts"), await p.inputValue("#gNote")], ["8.5", "Good ear."], "the grade typed so far stays");
  await p.click('[data-a="grade"]');
  await p.waitForFunction(() => /sent to Nexus/.test(document.querySelector("#gMsg").textContent));
  assert.deepEqual([db.grade.score, db.grade.note], [8.5, "Good ear."]);
  await p.screenshot({ path: path.join(shots, "grading.png"), fullPage: true });
  await p.context().close();
});

await step("Question or problem? sends a note with the piece on screen", async () => {
  const p = await open("#/ex/demo");
  await p.click("#bMenu"); await p.click("#bFeedback");
  await p.fill("#fbText", "The play button is stuck."); await p.click("#fbGo");
  await p.waitForFunction(() => document.querySelector("#fbPop").hidden);
  assert.deepEqual([db.note.kind, db.note.text], ["other", "Problem: The play button is stuck."]);
  assert.match(db.note.page, /Listening Map.*Demo Track in C/);
  await p.context().close();
});

await step("phone width: nothing runs off the side", async () => {
  for (const h of ["#/", "#/ex/demo", "#/g/M-9"]) {
    const p = await open(h, { viewport: { width: 375, height: 800 } });
    const wide = await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 ? "" : [...document.querySelectorAll("body *")].filter((e) => !e.closest(".tl") && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.tagName + "#" + e.id + "." + e.className).slice(0, 5).join(" "));
    assert.equal(wide, "", h);
    if (h === "#/") await p.screenshot({ path: path.join(shots, "start-phone.png"), fullPage: true });
    await p.context().close();
  }
});

await browser.close(); server.close();
if (errors.length) { console.error("Page errors:\n  " + errors.join("\n  ")); process.exit(1); }
console.log(`All passed. Screenshots in ${path.relative(root, shots)}/`);
