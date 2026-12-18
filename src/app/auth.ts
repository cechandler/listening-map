import { newSession, readSession, type Role } from "course-tool-lti/sessions";
import { one, run } from "./db";
import type { Names } from "./names";
export { userId } from "course-tool-lti/sessions";

interface Session { kind: "app"; courseId: string; userId: number; role: Role }
export interface Ctx {
  db: D1Database;
  env: any;
  course: { id: string; title: string; archived: number; settings: string };
  user: { id: number; role: Role };
  now: number;
  memo: { names?: Names; gradeTargets?: unknown };
}
export class UserError extends Error {}
export function randomHex(n = 12) {
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2,"0")).join("");
}
export function newAppSession(db: D1Database, data: Session) {
  return newSession(db, data, 12 * 3600000);
}
export async function enroll(db: D1Database, course: string, uid: number, role: Role) {
  const now = Date.now();
  await run(db, `INSERT INTO enrollments VALUES (?,?,?,?,?) ON CONFLICT(course_id,user_id)
    DO UPDATE SET last_seen=excluded.last_seen, role=excluded.role`, course, uid, role, now, now);
}
export async function context(env: any, sid?: string): Promise<Ctx | null> {
  const db = env.DB, s = await readSession<Session>(db, sid);
  if (s?.kind !== "app") return null;
  const course = await one<Ctx["course"]>(db, `SELECT c.* FROM courses c JOIN enrollments e ON c.id=e.course_id
    WHERE c.id=? AND e.user_id=? AND e.role=?`, s.courseId, s.userId, s.role);
  return course && { env, db, course, user: { id:s.userId, role:s.role }, now:Date.now(), memo:{} };
}
export function requireTeacher(c: Ctx) {
  if (c.user.role !== "teacher") throw new UserError("Only instructors can do that.");
}
export function requireOpenCourse(c: Ctx) {
  if (c.course.archived) throw new UserError("This course is archived.");
}
export function audit(c: Ctx, action: string, detail: unknown) {
  return run(c.db, "INSERT INTO audit(course_id,user_id,at,action,detail) VALUES(?,?,?,?,?)",
    c.course.id,c.user.id,c.now,action,JSON.stringify(detail));
}
