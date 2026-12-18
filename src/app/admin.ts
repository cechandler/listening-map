// Direct instructor sign-in at /admin, behind Cloudflare Access. The sign-in check is course-tool-lti/access: with
// ACCESS_TEAM_DOMAIN, ACCESS_AUD, or ADMIN_EMAILS unset, /admin is off, and the email is never stored.
import type { Hono } from "hono";
import { ADMIN_ISS, accessEmail, accessSub } from "course-tool-lti/access";
import { esc, page } from "course-tool-lti/html";
import { enroll, newAppSession, userId } from "./auth";
import { all, one } from "./db";

export { ADMIN_ISS };

export function mountAdmin(app: Hono<any>) {
  app.get("/admin", async (c) => {
    const who = await accessEmail(c);
    if (who.off) return c.text("Not found", 404);
    if (!who.email) return c.html(page("Listening Map admin", `<h1>Not signed in</h1><p>${esc(who.refused?.replace("Theory Lab", "Listening Map"))}</p>`), 403);
    const list = await all<any>(c.env.DB, `SELECT c.id, c.title, c.archived, c.created_at,
        (SELECT COUNT(*) FROM enrollments e WHERE e.course_id = c.id AND e.role = 'student') AS students,
        (SELECT COUNT(*) FROM activities l WHERE l.course_id = c.id) AS links
      FROM courses c ORDER BY c.archived, c.created_at DESC`);
    const rows = list.map((x) => `<tr><td>${esc(x.title)}${x.archived ? ' <span class="muted">(archived)</span>' : ""}</td><td>${x.students}</td><td>${x.links}</td>
      <td><form method="post" action="/admin/open" class="inline"><input type="hidden" name="course" value="${esc(x.id)}"><button>Open as instructor</button></form></td></tr>`).join("");
    return c.html(page("Listening Map admin", `<h1>Listening Map courses</h1><p class="sub">Signed in through Cloudflare Access. Opening a course gives you the instructor's view; courses are made from Nexus (add Listening Map to a Nexus course and open it).</p>
      ${list.length ? `<table><tr><th>Course</th><th>Students</th><th>Nexus links</th><th></th></tr>${rows}</table>` : "<p>No courses yet.</p>"}`), 200, { "Cache-Control": "no-store" });
  });
  app.post("/admin/open", async (c) => {
    const who = await accessEmail(c);
    if (who.off) return c.text("Not found", 404);
    if (!who.email) return c.html(page("Listening Map admin", `<h1>Not signed in</h1><p>${esc(who.refused?.replace("Theory Lab", "Listening Map"))}</p>`), 403);
    const form = await c.req.parseBody();
    const courseId = String(form.course || "");
    if (!(await one(c.env.DB, "SELECT id FROM courses WHERE id = ?", courseId))) return c.text("No such course.", 404);
    const sub = await accessSub(who.email);
    const uid = await userId(c.env.DB, ADMIN_ISS, sub);
    await enroll(c.env.DB, courseId, uid, "teacher");
    const sid = await newAppSession(c.env.DB, {
      kind: "app", userId: uid, courseId, role: "teacher",
    });
    return c.redirect(`/c/${encodeURIComponent(courseId)}/console#lm=${sid}`, 303);
  });
}
