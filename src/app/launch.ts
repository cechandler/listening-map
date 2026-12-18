import type { Context } from "hono";
import type { Launch } from "course-tool-lti/gateway";
import { ltiRole } from "course-tool-lti/sessions";
import { noteTarget } from "course-tool-lti/grades";
import { enroll, newAppSession, randomHex, userId } from "./auth";
import { one, run } from "./db";
import { presets } from "./presets";

export async function launch(c: Context<any>, l: Launch) {
  if (!l.contextId || !l.resourceLinkId || !l.sub) return c.text("Open this activity from a Nexus course.",400);
  const db = c.env.DB, now = Date.now(), role = ltiRole(l.roles);
  const uid = await userId(db,l.iss,l.sub);
  await run(db, `INSERT OR IGNORE INTO courses(id,iss,context_id,title,settings,created_at) VALUES(?,?,?,?,?,?)`,
    "C-"+randomHex(),l.iss,l.contextId,l.contextTitle || "Listening Map",JSON.stringify(presets["Music theory"]),now);
  const {id} = (await one<{id:string}>(db,"SELECT id FROM courses WHERE iss=? AND context_id=?",l.iss,l.contextId))!;
  await enroll(db,id,uid,role);
  const service = async (key:string,url?:string,scope?:string[]) => {
    if (!url || new URL(url).origin !== new URL(l.iss).origin) return;
    await run(db,`INSERT INTO kv(course_id,key,value) VALUES(?,?,?) ON CONFLICT(course_id,key) DO UPDATE SET value=excluded.value`,
      id,key,JSON.stringify({iss:l.iss,clientId:l.clientId,url,scope}));
  };
  await service("nrps:course",l.nrpsUrl);
  await service("lineitems",l.ags?.lineitems,l.ags?.scope);
  // The local launch page reuses sequential resource IDs after each restart.
  // Its custom parameters identify the activity across dev sessions.
  const local = c.env.DEV_LOGIN === "1" && l.iss === "http://localhost:5141" && l.contextId === "local-course";
  const linkId = local ? "local:" + JSON.stringify(l.custom) : l.resourceLinkId;
  const kind = ["assignment","maps"].includes(l.custom.kind) ? l.custom.kind : "";
  await run(db,`INSERT OR IGNORE INTO activities(id,course_id,link_id,kind,title,created_at,updated_at) VALUES(?,?,?,?,?,?,?)`,
    "A-"+randomHex(),id,linkId,kind,l.resourceLinkTitle || "Listening Map",now,now);
  const a = (await one<{id:string;kind:string;title:string;settings:string}>(db,
    "SELECT * FROM activities WHERE course_id=? AND link_id=?",id,linkId))!;
  if (a.kind !== "maps" && l.ags?.lineitem) await noteTarget(db,id,"asg:"+a.id,
    {iss:l.iss,clientId:l.clientId,lineitem:l.ags.lineitem,title:a.title});
  const sid = await newAppSession(db,{kind:"app",userId:uid,courseId:id,role});
  const ready = a.kind === "maps" || a.settings !== "{}";
  const route = ready ? (a.kind === "maps" ? "/" : "a/"+a.id) : (role==="teacher" ? "setup/" : "pending/")+a.id;
  return c.redirect(`/c/${id}#lm=${sid}&r=${route}`,303);
}
