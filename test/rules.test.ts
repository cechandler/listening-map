import { describe, expect, it } from "vitest";
import { classView, cleanComment, cleanLink, cleanListening, cleanMap, listeningGrade, mapIsBlank, mayOpenPeer } from "../src/app/rules";

const block = (start: number, end: number, label = "") => ({ id: "b" + start, start, end, label, color: "teal", aux: false, elide: false, comment: "" });
const map = (o: any = {}) => ({ app: "listening-map", version: 1, meta: { title: "Song", composer: "", student: "Sam Student", notes: "" }, source: { type: "youtube", youtubeId: "abcdefghijk", name: "v", duration: 60 },
  grid: { on: false, bpm: 120, bpb: 4, offset: 0, snap: false }, tierNames: ["Phrases"], tiers: [[block(0, 60)]], markers: [], instruments: [], ...o });

describe("listening assignment settings", () => {
  it("fills defaults and drops what isn't allowed", () => {
    const s = cleanListening({ settings: { grading: "stars", points: -3, classMap: "everyone", link: "javascript:alert(1)", opensAt: "x" } }).settings;
    expect(s).toMatchObject({ grading: "points", points: 10, classMap: "none", link: "", opensAt: 0, closesAt: 0 });
  });
  it("keeps valid choices", () => {
    expect(cleanListening({ settings: { grading: "complete", points: 25.5, classMap: "each", unit: "u-1", link: "https://youtu.be/abcdefghijk" } }).settings)
      .toMatchObject({ grading: "complete", points: 25.5, classMap: "each", unit: "u-1", link: "https://youtu.be/abcdefghijk" });
  });
  it("takes only https links", () => { expect(cleanLink("http://x.org/a.mp3")).toBe(""); expect(cleanLink('https://x.org/"><b>')).toBe(""); });
});

describe("a saved map", () => {
  it("keeps everything but the analyst's name", () => {
    const m = map({ custom: { a: 1 } }), r = cleanMap(m);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.json).not.toContain("Sam Student");
    expect(JSON.parse(r.json)).toEqual({ ...m, meta: { ...m.meta, student: "" } });
    expect(r.title).toBe("Song");
  });
  it("refuses other files and broken spans", () => {
    for (const bad of ["nope", "{}", JSON.stringify(map({ tiers: [] })), JSON.stringify(map({ tiers: [[{ start: 5, end: 2 }]] })), JSON.stringify(map({ markers: [{}] })), JSON.stringify(map({ instruments: [{ spans: 3 }] }))]) expect(cleanMap(bad).ok).toBe(false);
  });
  it("refuses a map over the size limit", () => { expect(cleanMap(map({ meta: { title: "x", notes: "y".repeat(200000) } })).ok).toBe(false); });
  it("knows a blank map", () => {
    expect(mapIsBlank(map())).toBe(true);
    expect(mapIsBlank(map({ tiers: [[block(0, 60, "A")]] }))).toBe(false);
    expect(mapIsBlank(map({ tiers: [[block(0, 30), block(30, 60)]] }))).toBe(false);
  });
});

describe("grades", () => {
  it("points run from 0 to the assignment's points", () => {
    const s = { grading: "points" as const, points: 20 };
    expect(listeningGrade(s, "17.5")).toEqual({ score: 17.5, max: 20 });
    expect(listeningGrade(s, 0)).toEqual({ score: 0, max: 20 });
    for (const bad of [21, -1, "", null, "good", true]) expect(listeningGrade(s, bad)).toBe(null);
  });
  it("complete or incomplete is 1 or 0 of 1", () => {
    const s = { grading: "complete" as const, points: 20 };
    expect(listeningGrade(s, "complete")).toEqual({ score: 1, max: 1 });
    expect(listeningGrade(s, "incomplete")).toEqual({ score: 0, max: 1 });
    expect(listeningGrade(s, 15)).toBe(null);
  });
});

describe("class comments", () => {
  const row = (id: string, user_id: number, kind = "class") => ({ id, user_id, kind, t: 1, body: "x", created_at: 1 });
  const rows = [row("a", 2), row("b", 3), row("g", 1, "grade")];
  it("hides others' until this student posts", () => {
    expect(classView(rows, 4, 2, false)).toEqual({ shown: [], hidden: 2 });
    expect(classView([...rows, row("c", 4)], 4, 2, false)).toMatchObject({ hidden: 0, shown: [{ id: "a" }, { id: "b" }, { id: "c" }] });
  });
  it("shows all to staff and the map's own student, never the grading comments", () => {
    expect(classView(rows, 9, 2, true).shown.map((r) => r.id)).toEqual(["a", "b"]);
    expect(classView(rows, 2, 2, false).shown.map((r) => r.id)).toEqual(["a", "b"]);
  });
  it("pins a comment inside the recording", () => {
    expect(cleanComment(75, " here ", 60)).toEqual({ t: 60, body: "here" });
    expect(cleanComment(5, "  ", 60)).toBe(null);
    expect(cleanComment(-1, "x", 60)).toBe(null);
    expect(cleanComment(1, "x".repeat(2001), 60)).toBe(null);
  });
  it("opens a classmate's map only after handing in", () => {
    expect(mayOpenPeer("each", true, true)).toBe(true);
    for (const a of [["none", true, true], ["published", true, true], ["each", false, true], ["each", true, false]] as const) expect(mayOpenPeer(a[0], a[1], a[2])).toBe(false);
  });
});

describe("beats, chords, and melody (decision 105)", () => {
  const base = { app: "listening-map", version: 1, source: { type: "file", duration: 10 }, tiers: [[{ start: 0, end: 10 }]], grid: {} };
  const key = { L: 0, a: 0, mode: "major" };
  it("keeps tapped beats and what was typed", () => {
    const r = cleanMap({ ...base, grid: { beats: [0, 0.5, 1.1] }, harmony: { key, chords: ["", "I V"], melody: [] } });
    expect(r.ok && JSON.parse(r.json).harmony.chords[1]).toBe("I V");
  });
  it("refuses beats out of order and anything but text", () => {
    expect(cleanMap({ ...base, grid: { beats: [0, 2, 1] } }).ok).toBe(false);
    expect(cleanMap({ ...base, harmony: { key, chords: [{}], melody: [] } }).ok).toBe(false);
    expect(cleanMap({ ...base, harmony: { key: {}, chords: [], melody: [] } }).ok).toBe(false);
  });
  it("a map with only chords isn't blank", () => {
    expect(mapIsBlank({ ...base, harmony: { key, chords: ["", "I"], melody: [] } })).toBe(false);
    expect(mapIsBlank({ ...base, harmony: { key, chords: [], melody: [] } })).toBe(true);
  });
});

// @ts-expect-error The editor engine is plain browser JavaScript.
import { Theory } from "../src/client/harmony-engine.js";
it("spells pitches and tracks chord membership across a key change", () => {
  expect(Theory.pn({L:3,a:1})).toBe("F♯");
  expect(Theory.KEYS.major).toContainEqual([0,0,0]);
  const h = Theory.harmonyLine({bpb:4,key:{L:0,a:0,mode:"major"},chords:["","I V6/5","G: V7 I"],melody:["","E D","F# G"]});
  expect(h.melody[2].say).toContain("third of V7");
  expect(h.chords[2].keyMark).toBe("G:");
});

it("rejects uploaded sources and malformed timeline attributes", () => {
  expect(cleanLink("file:F-0123456789abcdef01234567")).toBe("");
  expect(cleanMap(map({source:{type:"upload",fileId:"F-1"}})).ok).toBe(false);
  expect(cleanMap(map({tiers:[[{...block(0,60),id:'"'}]]})).ok).toBe(false);
});
