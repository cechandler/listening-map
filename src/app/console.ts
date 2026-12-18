import { SCOPE } from "course-tool-lti/lti";
import { accessToken } from "../platforms";
import { requireTeacher, type Ctx } from "./auth";
import { courseAsgs, sources } from "./activities";
import { all, one, json } from "./db";
import { queue } from "./grades";
import { courseNames, isStudent } from "./names";
import { listeningStates } from "./listening";
import { presets } from "./presets";

// Course copies can have gradebook columns before anyone has launched the resource links.
async function unopened(c:Ctx, links:Set<string>, targets:Set<string>) {
  const row = await one<{value:string}>(c.db,"SELECT value FROM kv WHERE course_id=? AND key='lineitems'",c.course.id);
  const service = json<any>(row?.value,null);
  const scope = service?.scope?.find((s:string)=>s===SCOPE.lineitemRead || s===SCOPE.lineitem);
  if (!scope) return null;
  try {
    const {token} = await accessToken(c.env,c.db,service.iss,service.clientId,[scope]);
    if (!token) return null;
    let url = service.url;
    const titles:string[] = [];
    for (let n=0;url && n<20;n++) {
      if (new URL(url).origin!==service.iss) return null;
      const res = await fetch(url,{headers:{Authorization:"Bearer "+token,Accept:"application/vnd.ims.lis.v2.lineitemcontainer+json"}});
      if (!res.ok) return null;
      for (const i of await res.json<any[]>()) {
        if ((i.tag==="listening-map" || i.resourceId==="assignment") && !links.has(String(i.resourceLinkId)) && !targets.has(i.id)) titles.push(i.label);
      }
      url = /<([^>]+)>;\s*rel="?next/.exec(res.headers.get("Link")||"")?.[1];
    }
    return titles;
  } catch { return null; }
}
export async function dashboard(c:Ctx) {
  requireTeacher(c);
  const [asgs,names,rows,users,feedback,targets,waiting,copy] = await Promise.all([
    courseAsgs(c), courseNames(c), listeningStates(c),
    all<{user_id:number}>(c.db,"SELECT user_id FROM enrollments WHERE course_id=? AND role='student'",c.course.id),
    all<{user_id:number}>(c.db,"SELECT * FROM feedback WHERE course_id=? ORDER BY created_at DESC",c.course.id),
    queue.targets(c),
    all<{what:string;user_id:number}>(c.db,"SELECT what,user_id FROM grade_queue WHERE course_id=? AND last_error!=''",c.course.id),
    sources(c)
  ]);
  const name = (id:number)=>names.names["u:"+id]?.name || "Student "+id;
  const students = users.map(({user_id:id})=>({id,name:name(id)}));
  const missing = names.missing.filter(m=>isStudent(m.roles)).map(m=>m.name || "Student");
  const work = rows.filter(r=>r.handed_n && !r.published).sort((a,b)=>a.handed_at-b.handed_at)
    .map(r=>({...r,name:name(r.user_id),pending:r.handed_at>r.graded_at}));
  const extra = await unopened(c,new Set(asgs.map(a=>a.link_id)),new Set(Object.values(targets).map(t=>t.lineitem)));
  return {title:c.course.title, settings:json(c.course.settings,{}), presets, students, missing, namesError:names.error,
    work, extra, copy:copy.map(s=>({...s,settings:json(s.settings,{})})),
    assignments:asgs.map(a=>({...a,started:rows.filter(r=>r.assignment_id===a.id).map(r=>r.user_id),linked:!!targets["asg:"+a.id], waiting:waiting.filter(w=>w.what==="asg:"+a.id).map(w=>name(w.user_id))})),
    feedback:feedback.map(f=>({...f,name:name(f.user_id)}))};
}
export async function retry(c:Ctx) {
  requireTeacher(c);
  return queue.retryGrades(c);
}
