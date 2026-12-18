// Names from Nexus (LTI Names and Role Provisioning Services). Each linked Nexus course's member list is fetched with a
// service token and kept in Worker memory for 10 minutes. Names are never written to D1, logs, or diagnostics; they
// reach instructor pages, and students only for classmates' shared listening maps (decision 104). When Nexus can't be reached, people get a stand-in name (Student 12) and the page says why.
import { fetchMembers, type Member } from "course-tool-lti/members";
import { accessToken } from "../platforms";
import type { Ctx } from "./auth";
import { all, json } from "./db";

export interface Names {
  names: Record<string, { name: string }>; // "u:<id>" -> name
  missing: Member[]; // in Nexus, never opened Listening Map
  error: string;
}
// Moodle's member list gives short role names ("Learner"), while launches give full URIs (".../membership#Learner").
export const isStudent = (roles: string[]) => roles.some((r) => r === "Learner" || r.endsWith("/membership#Learner"));
// Names for everyone enrolled in this course: from Nexus when it answers, else stand-ins.
export async function courseNames(c: Ctx): Promise<Names> {
  if (c.memo.names) return c.memo.names;
  const out: Names = { names: {}, missing: [], error: "" };
  const links = await all<{ value: string }>(c.db, "SELECT value FROM kv WHERE course_id = ? AND key LIKE 'nrps:%'", c.course.id);
  const subs = new Map<string, string>(); // iss|sub -> name
  const members: (Member & { iss: string })[] = [];
  for (const l of links) {
    const v = json<{ iss: string; clientId: string; url: string }>(l.value, null as any);
    if (!v || !v.url) continue;
    try {
      for (const m of await fetchMembers(c, accessToken, v.iss, v.clientId, v.url)) { members.push({ ...m, iss: v.iss }); if (m.name) subs.set(v.iss + "|" + m.sub, m.name); }
    } catch (e) {
      out.error = String((e as Error).message || e);
    }
  }
  const users = await all<{ id: number; iss: string; sub: string }>(c.db, "SELECT u.id, u.iss, u.sub FROM users u JOIN enrollments e ON e.user_id = u.id WHERE e.course_id = ?", c.course.id);
  const known = new Set<string>();
  for (const u of users) {
    known.add(u.iss + "|" + u.sub);
    out.names["u:" + u.id] = { name: u.iss === "cloudflare-access" ? "Administrator (direct sign-in)" : subs.get(u.iss + "|" + u.sub) || "Student " + u.id };
  }
  out.missing = members.filter((m) => !known.has(m.iss + "|" + m.sub) && m.status !== "Inactive" && m.status !== "Deleted");
  return (c.memo.names = out);
}
