export const MAP_MAX = 180000; // characters of map JSON
export const COMMENT_MAX = 2000;

export type Grading = "points" | "complete";
export type ClassMap = "none" | "published" | "each";
export interface ListeningSettings {
  intro: string; unit: string; opensAt: number; closesAt: number;
  grading: Grading; points: number;
  // none: each student's map goes only to the instructor. each: after handing in, students open and comment on each
  // other's maps. published: the instructor publishes one map and students comment on it (they make none).
  classMap: ClassMap;
  link: string; // a recording every student starts with, as a web link; blank lets students choose
  // Every assignment has these; a listening assignment has no questions, attempts, or access limits.
  maxAttempts: 0; preventIncomplete: false; accessCode: ""; allowedIps: string[]; ruleset: "";
}
export interface ListeningData { sections: never[]; settings: ListeningSettings }

const ms = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; };
const pick = <T extends string>(v: unknown, of: readonly T[], d: T): T => (of.includes(v as T) ? (v as T) : d);

export function cleanLink(v: unknown): string {
  const s = String(v || "").trim().slice(0, 500);
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s : "";
}

export function cleanListening(d: any): ListeningData {
  const s = d?.settings || {}, p = Number(s.points);
  return {
    sections: [],
    settings: {
      intro: String(s.intro || "").slice(0, 4000), unit: typeof s.unit === "string" && /^[a-z0-9-]{1,40}$/i.test(s.unit) ? s.unit : "",
      opensAt: ms(s.opensAt), closesAt: ms(s.closesAt),
      grading: pick(s.grading, ["points", "complete"], "points"), points: Number.isFinite(p) && p >= 0.01 ? Math.min(1000, Math.round(p * 100) / 100) : 10,
      classMap: pick(s.classMap, ["none", "published", "each"], "none"), link: cleanLink(s.link),
      maxAttempts: 0, preventIncomplete: false, accessCode: "", allowedIps: [], ruleset: "",
    },
  };
}

// A map from the page, checked before it is stored. The analyst's name is left out of what is kept: Listening Map knows
// whose map it is, and names come from Nexus when a page needs them.
export function cleanMap(raw: unknown): { ok: true; json: string; title: string } | { ok: false; error: string } {
  let m: any = raw;
  if (typeof raw === "string") { try { m = JSON.parse(raw); } catch { return { ok: false, error: "That isn't a listening map." }; } }
  // Identifiers, color names and textures are also used in timeline attributes.
  const safe = (x:any) => [x.id,x.texture,x.color].every(v => v == null || (typeof v === "string" && /^[a-z0-9_-]*$/i.test(v)));
  const spans = (a: any) => Array.isArray(a) && a.every((s: any) => s && safe(s) && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end >= s.start);
  if (!m || typeof m !== "object" || m.app !== "listening-map" || !m.source || typeof m.source !== "object" || !Array.isArray(m.tiers) || !m.tiers.length || !m.tiers.every(spans))
    return { ok: false, error: "That isn't a listening map." };
  if ((m.markers && !(Array.isArray(m.markers) && m.markers.every((x: any) => x && safe(x) && Number.isFinite(x.time)))) || (m.instruments && !(Array.isArray(m.instruments) && m.instruments.every((i: any) => i && safe(i) && spans(i.spans)))))
    return { ok: false, error: "That isn't a listening map." };
  const beats = m.grid?.beats, h = m.harmony, rows = (a: any) => Array.isArray(a) && a.length <= 1000 && a.every((x: any) => typeof x === "string" && x.length <= 200);
  if (beats !== undefined && !(Array.isArray(beats) && beats.length > 1 && beats.every((b: any, i: number) => Number.isFinite(b) && (!i || b > beats[i - 1])))) return { ok: false, error: "That isn't a listening map." };
  if (h !== undefined && !(h && typeof h === "object" && rows(h.chords) && rows(h.melody) && Number.isInteger(h.key?.L) && Number.isInteger(h.key?.a) && ["major", "minor"].includes(h.key?.mode))) return { ok: false, error: "That isn't a listening map." };
  if (m.source.type === "upload" || m.source.fileId) return { ok:false, error:"Choose a local file or a web link." };
  const out = { ...m, meta: { ...(m.meta || {}), student: "" } };
  const json = JSON.stringify(out);
  if (json.length > MAP_MAX) return { ok: false, error: "This map is too large to save. Shorten the longest comments." };
  return { ok: true, json, title: String(out.meta.title || "").trim().slice(0, 160) || "Untitled map" };
}

// Is there any analysis here, or only a recording with one empty block?
export function mapIsBlank(m: any): boolean {
  const said = (s: any) => !!(s && (s.label || s.labelEnd || s.comment));
  return !((m.tiers || []).some((t: any[]) => t.length > 1 || t.some(said)) || (m.markers || []).length || (m.instruments || []).some((i: any) => (i.spans || []).length)
    || (m.harmony?.chords || []).length || (m.harmony?.melody || []).length);
}

// The grade the instructor gives. Points: 0 to the assignment's points. Complete or incomplete: 1 of 1, or 0 of 1.
export function listeningGrade(s: Pick<ListeningSettings, "grading" | "points">, given: unknown): { score: number; max: number } | null {
  if (s.grading === "complete") return given === true || given === "complete" ? { score: 1, max: 1 } : given === false || given === "incomplete" ? { score: 0, max: 1 } : null;
  if (given === "" || given === null || given === undefined || typeof given === "boolean") return null;
  const n = Number(given);
  return Number.isFinite(n) && n >= 0 && n <= s.points ? { score: Math.round(n * 100) / 100, max: s.points } : null;
}

export interface CommentRow { id: string; user_id: number; kind: string; t: number; body: string; created_at: number }
export function cleanComment(t: unknown, body: unknown, duration: number): { t: number; body: string } | null {
  const n = Number(t), b = String(body ?? "").replace(/\r/g, "").trim();
  if (!b || b.length > COMMENT_MAX || !Number.isFinite(n) || n < 0) return null;
  return { t: Math.round(Math.min(n, duration > 0 ? duration : n) * 100) / 100, body: b };
}
// A class map's comments as one person sees them. Others' stay hidden (only counted) until this person has posted one.
// Staff, and the student whose map it is, see every comment.
export function classView(rows: CommentRow[], me: number, owner: number, staff: boolean): { shown: CommentRow[]; hidden: number } {
  const all = rows.filter((r) => r.kind === "class");
  if (staff || me === owner || all.some((r) => r.user_id === me)) return { shown: all, hidden: 0 };
  return { shown: [], hidden: all.length };
}
// May a student open this classmate's map? Only where maps are shared, it was handed in, and they handed in their own.
export function mayOpenPeer(classMap: ClassMap, peerHanded: boolean, mineHanded: boolean) {
  return classMap === "each" && peerHanded && mineHanded;
}

export function windowState(now: number, opensAt: number, closesAt: number): "open" | "closed" | "not-yet" {
  if (opensAt && now < opensAt) return "not-yet";
  if (closesAt && now >= closesAt) return "closed";
  return "open";
}
