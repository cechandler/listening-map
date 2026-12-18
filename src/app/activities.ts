import { randomHex, requireTeacher, requireOpenCourse, UserError, audit, type Ctx } from "./auth";
import { all, json, one, run } from "./db";
import { cleanListening, type ListeningSettings } from "./rules";
import { presets } from "./presets";

interface Row { id:string; kind:string; title:string; settings:string; archived:number; link_id:string }
function assignment(row:Row) {
  return {...row, ready:row.kind==="assignment" && row.settings!=="{}", settings:json<ListeningSettings>(row.settings,{} as ListeningSettings)};
}
export type Asg = ReturnType<typeof assignment>;
export async function asgById(c:Ctx,id:unknown) {
  const row = await one<Row>(c.db,"SELECT * FROM activities WHERE course_id=? AND id=?",c.course.id,String(id));
  return row && assignment(row);
}
export async function courseAsgs(c:Ctx) {
  return (await all<Row>(c.db,"SELECT * FROM activities WHERE course_id=? AND archived=0 AND kind!='maps' ORDER BY created_at",c.course.id)).map(assignment);
}
export async function sources(c:Ctx) {
  requireTeacher(c);
  return all<{id:string;course:string;title:string;settings:string}>(c.db,`SELECT a.id,c.title AS course,a.title,a.settings
    FROM activities a JOIN courses c ON c.id=a.course_id JOIN enrollments e ON e.course_id=c.id
    WHERE e.user_id=? AND e.role='teacher' AND c.id!=? AND a.kind='assignment' AND a.settings!='{}'
    ORDER BY c.created_at DESC,a.title`,c.user.id,c.course.id);
}
export async function saveActivity(c:Ctx,x:any) {
  requireTeacher(c);
  requireOpenCourse(c);
  const a = await asgById(c,x.id);
  if (!a || a.archived || a.kind==="maps") throw new UserError("Unknown activity.");
  const kind = a.kind || (x.kind==="maps" ? "maps" : "assignment");
  const title = String(x.title || "").trim().slice(0,160) || a.title;
  const source = x.source && (await sources(c)).find(s=>s.id===x.source);
  if (x.source && (!source || a.ready)) throw new UserError("Choose an assignment in another course you teach.");
  const defaults = source ? {...json<object>(source.settings,{}),opensAt:0,closesAt:0} : {};
  const raw = {...defaults,...x.settings};
  const s = cleanListening({settings:raw}).settings;
  if (raw.link && !s.link) throw new UserError("Use an HTTPS recording link.");
  if (s.closesAt && s.closesAt<=s.opensAt) throw new UserError("Closing time must follow opening time.");
  const batch = [c.db.prepare("UPDATE activities SET title=?,kind=?,settings=?,updated_at=? WHERE id=? AND course_id=?")
    .bind(title,kind,kind==="maps"?"{}":JSON.stringify(s),c.now,a.id,c.course.id)];
  if (kind==="maps") batch.push(c.db.prepare("DELETE FROM kv WHERE course_id=? AND key=?").bind(c.course.id,"grade:asg:"+a.id));
  if (source && s.classMap==="published") {
    batch.push(c.db.prepare(`INSERT INTO listening_maps(id,course_id,user_id,assignment_id,title,data,handed,published,handed_at,created_at,updated_at)
      SELECT ?,?,?,?,title,handed,handed,1,?,?,? FROM listening_maps WHERE assignment_id=? AND published=1 LIMIT 1`)
      .bind("M-"+randomHex(),c.course.id,c.user.id,a.id,c.now,c.now,c.now,source.id));
  }
  await c.db.batch(batch);
  if (source) await audit(c,"copy assignment",{from:source.id,to:a.id});
  return kind==="maps" ? "" : "a/"+a.id;
}
export async function saveSettings(c:Ctx,x:any) {
  requireTeacher(c);
  requireOpenCourse(c);
  const title = String(x.title || "").trim().slice(0,160);
  const list = (v:unknown):string[] => Array.isArray(v) ? [...new Set(v.map(i=>String(i).trim().slice(0,80)).filter(Boolean))].slice(0,60) : [];
  const themes = list(x.themes).filter(i=>presets["Music theory"].themes.includes(i));
  if (!title || !themes.includes(x.theme)) throw new UserError("Name the course and include the default theme in the allowed themes.");
  const settings = {themes, theme:x.theme, markerChips:list(x.markerChips), levelNames:list(x.levelNames),
    vocab:list(x.vocab).filter(i=>["Letters","Classical form","Phrase and theme","Song form","Production"].includes(i)),
    example:x.example==="k545"?"k545":"demo", welcome:String(x.welcome||"").slice(0,2000)};
  await run(c.db,"UPDATE courses SET title=?,settings=? WHERE id=?",title,JSON.stringify(settings),c.course.id);
  return true;
}
export async function sendFeedback(c:Ctx,_b:unknown,_i:unknown,x:any) {
  requireOpenCourse(c);
  const text = String(x.text||"").trim().slice(0,4000);
  if (!text) throw new UserError("Write a message first.");
  await run(c.db,"INSERT INTO feedback(id,course_id,user_id,kind,text,page,created_at) VALUES(?,?,?,?,?,?,?)",
    "F-"+randomHex(),c.course.id,c.user.id,String(x.kind||"other").slice(0,40),text,String(x.page||"").slice(0,200),c.now);
  return true;
}
export async function done(c:Ctx,id:string) {
  requireTeacher(c);
  await run(c.db,"UPDATE feedback SET status='done' WHERE course_id=? AND id=?",c.course.id,id);
  return true;
}
