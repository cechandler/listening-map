import { requireTeacher, requireOpenCourse, type Ctx, audit, UserError, randomHex } from "./auth";
import { all, json, one, run } from "./db";
import { linked, sendGrade } from "./grades";
import { courseNames } from "./names";
import { windowState, classView, cleanComment, cleanMap, listeningGrade, mapIsBlank, mayOpenPeer, type CommentRow } from "./rules";
import { asgById, courseAsgs, type Asg } from "./activities";

interface MapRow {
  id: string; user_id: number; assignment_id: string; title: string; data: string; rev: number; handed: string; handed_at: number; handed_n: number;
  published: number; score: number | null; max: number | null; note: string; graded_at: number; created_at: number; updated_at: number;
}
export type MapState = Omit<MapRow, "data" | "handed" | "note">;
const LITE = "id, user_id, assignment_id, title, rev, handed_at, handed_n, published, score, max, graded_at, created_at, updated_at";
const FREE_MAX = 200;

const isStaff = (c: Ctx) => c.user.role === "teacher";
const setOf = (a: Asg) => a.settings;
const winOf = (c: Ctx, a: Asg) => windowState(c.now, a.settings.opensAt || 0, a.settings.closesAt || 0);

// Every map for this course's listening assignments (or one assignment's), without their contents.
export async function listeningStates(c: Ctx, asgId = ""): Promise<MapState[]> {
  return asgId ? all<MapState>(c.db, `SELECT ${LITE} FROM listening_maps WHERE course_id = ? AND assignment_id = ?`, c.course.id, asgId)
    : all<MapState>(c.db, `SELECT ${LITE} FROM listening_maps WHERE course_id = ? AND assignment_id != ''`, c.course.id);
}
// The signed-in student's line on an assignment, for the lists and Home.
export function listeningLine(a: Asg, mine: MapState | undefined) {
  const s = setOf(a);
  return { classMap: s.classMap, started: !!mine, handed: mine?.handed_at || 0, graded: mine?.graded_at || 0, ...(mine?.graded_at ? { score: mine.score, max: mine.max, grading: s.grading } : {}) };
}

async function rowOf(c: Ctx, id: unknown): Promise<MapRow> {
  const r = await one<MapRow>(c.db, "SELECT * FROM listening_maps WHERE id = ? AND course_id = ?", String(id || "").slice(0, 40), c.course.id);
  if (!r) throw new UserError("That map doesn't exist. It may have been deleted.");
  return r;
}
async function mineOf(c: Ctx, asgId: string) {
  return one<MapRow>(c.db, "SELECT * FROM listening_maps WHERE course_id = ? AND assignment_id = ? AND user_id = ?", c.course.id, asgId, c.user.id);
}
async function ownRow(c: Ctx, id: unknown) {
  const r = await rowOf(c, id);
  if (r.user_id !== c.user.id) throw new UserError("This map belongs to another account.");
  return r;
}
async function listenAsg(c: Ctx, id: unknown) {
  const a = await asgById(c, id);
  if (!a || !a.ready || (a.archived && !isStaff(c))) throw new UserError("That listening assignment isn't in this course.");
  return a;
}
const asgOut = (c: Ctx, a: Asg) => {
  const s = setOf(a);
  return { id: a.id, title: a.title, intro: s.intro, window: winOf(c, a), opensAt: a.settings.opensAt || 0, closesAt: a.settings.closesAt || 0, grading: s.grading, points: s.points, classMap: s.classMap, link: s.link };
};
async function comments(c: Ctx, mapId: string) {
  return all<CommentRow>(c.db, "SELECT id, user_id, kind, t, body, created_at FROM listening_comments WHERE course_id = ? AND map_id = ? ORDER BY t, created_at", c.course.id, mapId);
}
async function named(c: Ctx, rows: CommentRow[]) {
  if (!rows.length) return [];
  const nm = await courseNames(c);
  return rows.map((r) => ({ id: r.id, kind: r.kind, t: r.t, body: r.body, at: r.created_at, mine: r.user_id === c.user.id, name: nm.names["u:" + r.user_id]?.name || "Student " + r.user_id }));
}

/* ---------- Opening ---------- */
// The page's menu: this person's maps, and the course's listening assignments that are open to them.
export async function listenHome(c: Ctx) {
  const rows = await all<MapState>(c.db, `SELECT ${LITE} FROM listening_maps WHERE course_id = ? AND user_id = ? ORDER BY updated_at DESC`, c.course.id, c.user.id);
  const asgs = (await courseAsgs(c)).filter((a) => a.ready && (isStaff(c) || winOf(c, a) !== "not-yet"));
  const title = new Map(asgs.map((a) => [a.id, a.title]));
  return {
    course: { id: c.course.id, name: c.course.title, archived: !!c.course.archived }, role: c.user.role,
    maps: rows.filter((r) => !r.assignment_id).map((r) => ({ id: r.id, title: r.title, updated: r.updated_at })),
    assignments: asgs.map((a) => { const m = rows.find((r) => r.assignment_id === a.id); return { ...asgOut(c, a), map: m?.id || "", ...listeningLine(a, m), title: title.get(a.id) }; }),
  };
}

// What the page shows for an address. { map } opens one of this person's own; { asg } an assignment (their map for it,
// or the published class map); { view } a shared map of a classmate's, or the published one; { grade } a student's
// work, for the instructor.
export async function listenOpen(c: Ctx, what: any) {
  what = what || {};
  if (what.grade) return openGrade(c, what.grade);
  if (what.view) return openShared(c, await rowOf(c, what.view));
  if (what.map) {
    const r = await ownRow(c, what.map);
    return r.assignment_id ? openAsg(c, await listenAsg(c, r.assignment_id)) : { mode: "edit", map: editOut(r), asg: null, comments: [] };
  }
  return openAsg(c, await listenAsg(c, what.asg));
}
const editOut = (r: MapRow) => ({ id: r.id, title: r.title, rev: r.rev, data: json(r.data, null), updated: r.updated_at, handed: r.handed_at, published: !!r.published, changed: !!r.handed_at && r.data !== r.handed });

async function openAsg(c: Ctx, a: Asg): Promise<any> {
  const s = setOf(a), staff = isStaff(c), w = winOf(c, a);
  if (!staff && w === "not-yet") throw new UserError("This assignment isn't open yet.");
  if (!staff && s.classMap === "published") {
    const pub = await one<MapRow>(c.db, "SELECT * FROM listening_maps WHERE course_id = ? AND assignment_id = ? AND published = 1", c.course.id, a.id);
    if (!pub) throw new UserError("Your instructor hasn't published the class map yet. Check back later.");
    return openShared(c, pub);
  }
  const r = await mineOf(c, a.id);
  const cs = r ? await comments(c, r.id) : [];
  // The grade and its comments appear once the instructor sends them; class comments on a student's own map always show.
  const show = cs.filter((x) => x.kind === "class" || (x.kind === "grade" && x.created_at <= r!.graded_at));
  return { mode: "edit", map: r ? editOut(r) : null, asg: asgOut(c, a), linked: staff ? await linked(c, a.id) : undefined, comments: await named(c, show), grade: r && r.graded_at ? { score: r.score, max: r.max, note: r.note, at: r.graded_at, again: r.handed_at > r.graded_at } : null };
}

// A map shared with the class: the published one, or a classmate's where students open each other's.
export async function openShared(c: Ctx, r: MapRow) {
  const a = await listenAsg(c, r.assignment_id), s = setOf(a), staff = isStaff(c), own = r.user_id === c.user.id;
  if (!staff && winOf(c, a) === "not-yet") throw new UserError("This assignment isn't open yet.");
  const mine = own ? r : await mineOf(c, a.id);
  const may = staff || (r.published && s.classMap === "published") || own || mayOpenPeer(s.classMap, !!r.handed_at && !r.published, !!mine?.handed_at);
  if (!may) throw new UserError(s.classMap === "each" ? "Hand in your own map first. Then you can open your classmates'." : "That map isn't shared with the class.");
  const v = classView(await comments(c, r.id), c.user.id, r.user_id, staff), nm = await courseNames(c);
  // Grading pins for work on a published map live on the student's private row.
  if (r.published && mine?.graded_at && !own) {
    const pins = await comments(c, mine.id);
    v.shown.push(...pins.filter(x => x.kind === "grade" && x.created_at <= mine.graded_at));
    v.shown.sort((a,b) => a.t - b.t);
  }
  return {
    mode: "class", asg: asgOut(c, a), map: { id: r.id, title: r.title, data: json(r.handed, null), handed: r.handed_at, published: !!r.published, name: nm.names["u:" + r.user_id]?.name || "Student " + r.user_id, own },
    comments: await named(c, v.shown), hidden: v.hidden, canComment: !c.course.archived && (staff || winOf(c, a) === "open"),
    grade: mine && mine.graded_at && s.classMap === "published" ? { score: mine.score, max: mine.max, note: mine.note, at: mine.graded_at, again: mine.handed_at > mine.graded_at } : null,
  };
}

// The maps students can open in an "each other's maps" assignment.
export async function listenClass(c: Ctx, asgId: unknown) {
  const a = await listenAsg(c, asgId), staff = isStaff(c);
  if (setOf(a).classMap !== "each") throw new UserError("Maps aren't shared with the class in this assignment.");
  const rows = (await listeningStates(c, a.id)).filter((r) => r.handed_at);
  if (!staff && !rows.some((r) => r.user_id === c.user.id)) throw new UserError("Hand in your own map first. Then you can open your classmates'.");
  const n = new Map((await all<{ map_id: string; n: number; mine: number }>(c.db, "SELECT c.map_id, COUNT(*) AS n, SUM(c.user_id = ?) AS mine FROM listening_comments c JOIN listening_maps m ON m.id = c.map_id WHERE c.course_id = ? AND c.kind = 'class' AND m.assignment_id = ? GROUP BY c.map_id", c.user.id, c.course.id, a.id)).map((x) => [x.map_id, x]));
  const nm = await courseNames(c);
  return {
    asg: asgOut(c, a), namesProblem: staff ? nm.error : "",
    maps: rows.map((r) => ({ id: r.id, title: r.title, name: nm.names["u:" + r.user_id]?.name || "Student " + r.user_id, mine: r.user_id === c.user.id, comments: Number(n.get(r.id)?.n) || 0, commented: !!Number(n.get(r.id)?.mine) }))
      .sort((x, y) => Number(y.mine) - Number(x.mine) || x.name.localeCompare(y.name)),
  };
}

/* ---------- Saving and handing in ---------- */
// spec: { id?, asg?, data, rev }. A save from a page that started from an older copy (two tabs) is refused, so
// nothing is overwritten without the person knowing.
export async function listenSave(c: Ctx, spec: any) {
  requireOpenCourse(c);
  spec = spec || {};
  const m = cleanMap(spec.data);
  if (!m.ok) throw new UserError(m.error);
  if (spec.id) {
    const r = await ownRow(c, spec.id);
    if (r.assignment_id && !isStaff(c)) {
      const a = await listenAsg(c,r.assignment_id);
      if (a.settings.classMap === "published" || winOf(c,a) !== "open") throw new UserError("This assignment isn't open.");
    }
    const up = await run(c.db, "UPDATE listening_maps SET data = ?, title = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND rev = ?", m.json, m.title, c.now, r.id, Number(spec.rev) || 0);
    if (!up.meta.changes) return { stale: true, rev: (await rowOf(c, r.id)).rev };
    return { id: r.id, rev: r.rev + 1, at: c.now };
  }
  let asgId = "";
  if (spec.asg) {
    const a = await listenAsg(c, spec.asg);
    if (!isStaff(c) && (setOf(a).classMap === "published" || winOf(c, a) !== "open")) throw new UserError("This assignment isn't open.");
    asgId = a.id;
  } else {
    const n = await one<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM listening_maps WHERE course_id = ? AND user_id = ? AND assignment_id = ''", c.course.id, c.user.id);
    if ((n?.n || 0) >= FREE_MAX) throw new UserError(`You have ${FREE_MAX} maps in this course. Delete one first.`);
  }
  const id = "M-" + randomHex(12);
  const ins = await run(c.db, "INSERT OR IGNORE INTO listening_maps (id, course_id, user_id, assignment_id, title, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", id, c.course.id, c.user.id, asgId, m.title, m.json, c.now, c.now);
  if (!ins.meta.changes) return { stale: true, rev: 0 };
  return { id, rev: 1, at: c.now };
}
export async function listenDelete(c: Ctx, id: unknown) {
  requireOpenCourse(c);
  const r = await ownRow(c, id);
  if (r.published) throw new UserError("This map is published to the class. Take it down first.");
  if (r.handed_at) throw new UserError("A map you handed in can't be deleted. You can change it and hand it in again while the assignment is open.");
  await c.db.batch([c.db.prepare("DELETE FROM listening_comments WHERE map_id = ?").bind(r.id), c.db.prepare("DELETE FROM listening_maps WHERE id = ?").bind(r.id)]);
  return listenHome(c);
}
// Hands in the saved map for its assignment. It can be handed in again until the assignment closes.
export async function listenHandIn(c: Ctx, id: unknown) {
  requireOpenCourse(c);
  const r = await ownRow(c, id), a = await listenAsg(c, r.assignment_id);
  if (isStaff(c)) throw new UserError("Instructors don't hand in maps. Publish it to the class instead.");
  if (a.settings.classMap === "published" || winOf(c, a) !== "open") throw new UserError("This assignment is closed.");
  if (mapIsBlank(json(r.data, {}))) throw new UserError("This map is still blank. Add blocks, labels, markers, or comments first.");
  await run(c.db, "UPDATE listening_maps SET handed = data, handed_at = ?, handed_n = handed_n + 1 WHERE id = ?", c.now, r.id);
  return openAsg(c, a);
}

/* ---------- Comments on shared maps ---------- */
export async function listenComment(c: Ctx, mapId: unknown, t: unknown, body: unknown) {
  requireOpenCourse(c);
  const r = await rowOf(c, mapId), view = await openShared(c, r);
  if (!view.canComment) throw new UserError("This assignment is closed, so comments are closed too.");
  const cm = cleanComment(t, body, Number((view.map.data as any)?.source?.duration) || 0);
  if (!cm) throw new UserError("Write a comment of up to 2,000 characters.");
  const n = await one<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM listening_comments WHERE map_id = ? AND user_id = ?", r.id, c.user.id);
  if ((n?.n || 0) >= 100) throw new UserError("You have 100 comments on this map. Delete one first.");
  await run(c.db, "INSERT INTO listening_comments (id, course_id, map_id, user_id, kind, t, body, created_at) VALUES (?, ?, ?, ?, 'class', ?, ?, ?)", "K-" + randomHex(12), c.course.id, r.id, c.user.id, cm.t, cm.body, c.now);
  // On a published map the comments are the student's work, so their first one puts them on the grading list.
  if (r.published && !isStaff(c)) await run(c.db, `INSERT INTO listening_maps (id, course_id, user_id, assignment_id, title, handed_at, handed_n, created_at, updated_at) VALUES (?, ?, ?, ?, 'Comments', ?, 1, ?, ?)
    ON CONFLICT (course_id, assignment_id, user_id) WHERE assignment_id != '' DO UPDATE SET handed_at = excluded.handed_at, handed_n = handed_n + 1`, "M-" + randomHex(12), c.course.id, c.user.id, r.assignment_id, c.now, c.now, c.now);
  return openShared(c, r);
}
// Anyone deletes their own; an instructor deletes any.
export async function listenUncomment(c: Ctx, id: unknown) {
  requireOpenCourse(c);
  const k = await one<{ id: string; map_id: string; user_id: number; kind: string }>(c.db, "SELECT id, map_id, user_id, kind FROM listening_comments WHERE id = ? AND course_id = ?", String(id || ""), c.course.id);
  if (!k) throw new UserError("That comment is already gone.");
  if (k.user_id !== c.user.id && c.user.role !== "teacher") throw new UserError("You can delete only your own comments.");
  await run(c.db, "DELETE FROM listening_comments WHERE id = ?", k.id);
  if (k.user_id !== c.user.id) await audit(c, "delete comment", { map: k.map_id, student: "u:" + k.user_id });
  return k.kind === "grade" ? true : openShared(c, await rowOf(c, k.map_id));
}
// Shares the instructor's own map for this assignment with the class (the saved copy as it is now), or takes it down.
export async function listenPublish(c: Ctx, id: unknown, on: unknown) {
  requireTeacher(c);
  requireOpenCourse(c);
  const r = await ownRow(c, id), a = await listenAsg(c, r.assignment_id);
  if (on && setOf(a).classMap !== "published") throw new UserError("This assignment doesn't use one published map. Change its Class map setting in the console first.");
  if (on && mapIsBlank(json(r.data, {}))) throw new UserError("This map is still blank.");
  await run(c.db, "UPDATE listening_maps SET published = 0, handed_at = 0 WHERE course_id = ? AND assignment_id = ? AND published = 1", c.course.id, a.id);
  if (on) await run(c.db, "UPDATE listening_maps SET published = 1, handed = data, handed_at = ? WHERE id = ?", c.now, r.id);
  await audit(c, on ? "publish class map" : "take down class map", { assignment: a.id, title: a.title });
  return openAsg(c, a);
}

/* ---------- Grading ---------- */
async function openGrade(c: Ctx, id: unknown) {
  requireTeacher(c);
  const r = await rowOf(c, id), a = await listenAsg(c, r.assignment_id), s = setOf(a);
  if (!r.handed_at || r.published || !r.handed_n) throw new UserError("This student hasn't handed anything in yet.");
  const nm = await courseNames(c), name = (u: number) => nm.names["u:" + u]?.name || "Student " + u;
  const pub = s.classMap === "published" ? await one<MapRow>(c.db, "SELECT * FROM listening_maps WHERE course_id = ? AND assignment_id = ? AND published = 1", c.course.id, a.id) : null;
  const on = pub || r;
  const mine = await comments(c, r.id);
  // A student graded on their comments to the published map: those comments, with the grading comments kept on their own row.
  const work = pub ? (await comments(c, pub.id)).filter((x) => x.user_id === r.user_id) : mine.filter((x) => x.kind === "class");
  const peer = s.classMap === "each" ? (await one<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM listening_comments k JOIN listening_maps m ON m.id = k.map_id WHERE k.course_id = ? AND k.kind = 'class' AND k.user_id = ? AND m.assignment_id = ? AND m.user_id != ?", c.course.id, r.user_id, a.id, r.user_id))?.n || 0 : null;
  const queue = (await listeningStates(c)).filter((x) => x.handed_n && x.handed_at > x.graded_at && !x.published && x.id !== r.id).sort((x, y) => x.handed_at - y.handed_at);
  return {
    mode: "grade", asg: asgOut(c, a), map: { id: r.id, title: on.title, data: json(on.handed, null), handed: r.handed_at, times: r.handed_n, name: name(r.user_id) },
    onlyComments: !!pub, peerComments: peer, comments: await named(c, work.concat(mine.filter((x) => x.kind === "grade"))), linked: await linked(c, a.id),
    grade: r.graded_at ? { score: r.score, max: r.max, note: r.note, at: r.graded_at, again: r.handed_at > r.graded_at } : null,
    next: queue[0] ? { id: queue[0].id, name: name(queue[0].user_id) } : null, waiting: queue.length,
  };
}
export async function listenGradeComment(c: Ctx, mapId: unknown, t: unknown, body: unknown) {
  requireTeacher(c);
  requireOpenCourse(c);
  const g = await openGrade(c, mapId), cm = cleanComment(t, body, Number((g.map.data as any)?.source?.duration) || 0);
  if (!cm) throw new UserError("Write a comment of up to 2,000 characters.");
  await run(c.db, "INSERT INTO listening_comments (id, course_id, map_id, user_id, kind, t, body, created_at) VALUES (?, ?, ?, ?, 'grade', ?, ?, ?)", "K-" + randomHex(12), c.course.id, g.map.id, c.user.id, cm.t, cm.body, c.now);
  return openGrade(c, mapId);
}
// Saves the grade and note, shows them (with the pinned comments) to the student, and sends the score to Nexus.
export async function listenGrade(c: Ctx, mapId: unknown, given: unknown, note: unknown) {
  requireTeacher(c);
  requireOpenCourse(c);
  const r = await rowOf(c, mapId), a = await listenAsg(c, r.assignment_id), s = setOf(a);
  if (!r.handed_at || r.published || !r.handed_n) throw new UserError("This student hasn't handed anything in yet.");
  const g = listeningGrade(s, given);
  if (!g) throw new UserError(s.grading === "complete" ? "Choose complete or incomplete." : `Give points from 0 to ${s.points}.`);
  const n = String(note || "").trim().slice(0, 4000);
  await run(c.db, "UPDATE listening_maps SET score = ?, max = ?, note = ?, graded_at = ? WHERE id = ?", g.score, g.max, n, c.now, r.id);
  await audit(c, "grade listening map", { map: r.id, assignment: a.id, student: "u:" + r.user_id, score: g.score, max: g.max });
  const sent = await sendGrade(c, a.id, r.user_id, g.score, g.max, n.slice(0, 1000));
  return { ...(await openGrade(c, r.id)), sent };
}
