import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { createFakeMoodle, MEMBERS } from "course-tool-lti/fake-moodle";
import { jwtVerify } from "jose";

const tool="http://localhost:5142", issuer="http://localhost:5143";
let fail=false;
// Moodle's member list gives short role names ("Learner"), unlike launches.
const members=MEMBERS.map(m=>({...m,roles:m.roles.map(r=>r.split("#").pop())}));
const moodle=await createFakeMoodle({tool,port:5143,name:"Listening Map",members,failScore:()=>fail});
const {received}=moodle;
const state=fs.mkdtempSync(path.join(os.tmpdir(),"lm-test-"));
const check=(name,condition,detail)=>{ assert.ok(condition,name+" "+(detail||"")); console.log("PASS",name); };
const platform=JSON.parse(fs.readFileSync(".dev.vars.example","utf8").split("\n")[0].split("=")[1].replaceAll("5141","5143"));
const vars = {DEV_PLATFORMS:JSON.stringify(platform),ACCESS_TEAM_DOMAIN:issuer,ACCESS_AUD:"test-aud",ADMIN_EMAILS:"admin@example.org"};
const wrangler="node_modules/.bin/wrangler";
const local=["--local","--persist-to",state];
execFileSync(wrangler,["d1","migrations","apply","listening-map-test",...local],{stdio:"inherit"});
await moodle.start();
const worker=spawn(wrangler,["dev","--port","5142",...local,...Object.entries(vars).flatMap(([k,v])=>["--var",k+":"+v])],
  {detached:true,env:{...process.env,CI:"1"},stdio:["ignore","pipe","pipe"]});
let logs="";
worker.stdout.on("data",d=>logs+=d);
worker.stderr.on("data",d=>logs+=d);
function session(r) {
  const loc=r.headers.get("location");
  assert.equal(r.status,303,loc||"Launch failed");
  const [course,hash]=loc.slice(3).split("#"), p=new URLSearchParams(hash);
  return {course:course.split("/")[0],sid:p.get("lm"),route:p.get("r"),loc};
}
async function launch(sub,link="home",kind="maps",context="course",item=88) {
  const {loc}=await moodle.login();
  const id_token=await moodle.launchToken({nonce:loc.searchParams.get("nonce"),sub,role:sub==="teacher-1"?"teacher":"student",
    context,custom:{kind},link:{id:link,title:link},item});
  const fields={state:loc.searchParams.get("state"),id_token};
  const res=await moodle.post("/lti/launch",fields);
  if (res.status!==303) throw Error(await res.text());
  if (sub==="early") assert.equal((await moodle.post("/lti/launch",fields)).status,401);
  return session(res);
}
async function api(user,fn,...args) {
  const r=await fetch(tool+"/api/"+fn,{method:"POST",headers:{"X-LM-Session":user.sid,"X-LM-Course":user.course,"Content-Type":"application/json"},body:JSON.stringify(args)});
  const result=await r.json();
  if (!result.ok) throw Error(result.error);
  return result.v;
}
async function picker() {
  const {loc}=await moodle.login(tool+"/lti/deeplink");
  const id_token=await moodle.launchToken({nonce:loc.searchParams.get("nonce"),sub:"teacher-1",role:"teacher",extra:{
    "https://purl.imsglobal.org/spec/lti/claim/message_type":"LtiDeepLinkingRequest",
    "https://purl.imsglobal.org/spec/lti/claim/target_link_uri":tool+"/lti/deeplink",
    "https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings":{deep_link_return_url:issuer+"/return"}
  }});
  const html=await (await moodle.post("/lti/deeplink",{state:loc.searchParams.get("state"),id_token})).text();
  const sid=/name="s" value="([^"]+)"/.exec(html)?.[1];
  assert.ok(sid,html);
  for (const item of ["assignment","maps"]) {
    const body=await (await moodle.post("/lti/deeplink/return",{s:sid,item,points:10})).text();
    const token=body.match(/eyJ[\w.-]+/)[0];
    const {payload}=await jwtVerify(token,moodle.toolKeys);
    const [choice]=payload["https://purl.imsglobal.org/spec/lti-dl/claim/content_items"];
    assert.equal(choice.custom.kind,item);
    assert.equal(!!choice.lineItem,item==="assignment");
  }
}
const map = (title, label = "A") => ({ app: "listening-map", version: 1, meta: { title, composer: "", student: "Typed Name", notes: "" }, source: { type: "youtube", youtubeId: "abcdefghijk", name: "v", duration: 100 },
  grid: { on: false, bpm: 120, bpb: 4, offset: 0, snap: false }, tierNames: ["Phrases"], tiers: [[{ id: "x", start: 0, end: 100, label, color: "teal", aux: false, elide: false, comment: "" }]], markers: [], instruments: [] });

async function exercise() {
  await picker();
  const early=await launch("early","Map a verse","assignment");
  assert.match(early.route,/^pending/);
  const teacherSid=await launch("teacher-1");
  assert.equal(teacherSid.route,"/");
  assert.match(await (await fetch(tool+"/c/"+early.course)).text(),/app.js/);
  await assert.rejects(api(early,"dashboard"),/instructors/);
  await assert.rejects(api(early,"saveActivity",{id:early.route.split("/")[1]}),/instructors/);
  const make=async(title,settings)=>{
    const instructor=await launch("teacher-1",title,"assignment","course",title==="Map a verse"?88:89);
    assert.match(instructor.route,/^setup/);
    const id=instructor.route.split("/")[1];
    await api(instructor,"saveActivity",{id,title,settings});
    return {id};
  };
  let count=0;
  const newStudent=()=>launch("new-"+ ++count);
  const refused = async (p) => { try { await p; return ""; } catch (e) { return e.message; } };
  const save = (sid, o) => api(sid, "listenSave", o);
  // Free maps.
  const a = await newStudent(), b = await newStudent(), d = await newStudent();
  let m = await save(a, { data: map("My song") });
  check("listen: a new map saves", /^M-/.test(m.id) && m.rev === 1);
  m = { ...m, ...(await save(a, { id: m.id, rev: 1, data: map("My song", "Verse") })) };
  const o = await api(a, "listenOpen", { map: m.id });
  check("listen: it opens as it was saved, without the typed name", o.map.data.tiers[0][0].label === "Verse" && o.map.data.meta.student === "" && o.map.rev === 2);
  const stale = await save(a, { id: m.id, rev: 1, data: map("My song", "Old tab") });
  check("listen: an older copy can't overwrite a newer one", stale.stale === true && (await api(a, "listenOpen", { map: m.id })).map.data.tiers[0][0].label === "Verse");
  check("listen: another student can't open or change it", /another account/.test(await refused(api(b, "listenOpen", { map: m.id }))) && /another account/.test(await refused(save(b, { id: m.id, rev: 2, data: map("x") }))) && /another account/.test(await refused(api(teacherSid, "listenOpen", { map: m.id }))));
  check("listen: other files are refused", /isn't a listening map/.test(await refused(save(a, { data: { hello: 1 } }))));
  check("listen: the start screen lists my maps only", (await api(a, "listenHome")).maps.length === 1 && (await api(b, "listenHome")).maps.length === 0);
  check("listen: a free map can be deleted", (await api(a, "listenDelete", m.id)).maps.length === 0);

  // Each other's maps, graded in points, with a Nexus grade column.
  const each = await make("Map a verse", { classMap: "each", points: 20, intro: "Map it." });

  const one=await launch("drill-student-1","Map a verse","assignment");
  const two=await launch("student-42","Map a verse","assignment");
  assert.equal(one.route,"a/"+each.id);
  const m1 = await save(one, { asg: each.id, data: map("Alex's map", "") });
  check("listen: a blank map can't be handed in", /still blank/.test(await refused(api(one, "listenHandIn", m1.id))));
  await save(one, { id: m1.id, rev: 1, data: map("Alex's map", "Verse") });
  check("listen: one map per student per assignment", (await save(one, { asg: each.id, data: map("second") })).stale === true);
  const m2 = await save(two, { asg: each.id, data: map("Sam's map", "Chorus") });
  check("listen: classmates' maps wait until you hand in", /Hand in your own map first/.test(await refused(api(two, "listenClass", each.id))) && /Hand in your own map first/.test(await refused(api(two, "listenOpen", { view: m1.id }))));
  let h = await api(one, "listenHandIn", m1.id);
  check("listen: handing in", h.map.handed > 0 && !h.map.changed);
  await api(two, "listenHandIn", m2.id);
  await save(one, { id: m1.id, rev: 2, data: map("Alex's map", "Later change") });
  const list = await api(two, "listenClass", each.id);
  check("listen: classmates see names from Nexus, their own map first", list.maps.length === 2 && list.maps[0].mine && list.maps[1].name === "Alex Onefield", JSON.stringify(list.maps));
  let v = await api(two, "listenOpen", { view: m1.id });
  check("listen: what is shared is the copy handed in, not later changes", v.mode === "class" && v.map.data.tiers[0][0].label === "Verse" && v.map.name === "Alex Onefield");
  // Post-first rule.
  await api(two, "listenComment", m1.id, 30, "The bass enters here.");

  const three=await launch("listen-three");
  const m3 = await save(three, { asg: each.id, data: map("Third", "B") }); await api(three, "listenHandIn", m3.id);
  v = await api(three, "listenOpen", { view: m1.id });
  check("listen: others' comments stay hidden until you post", v.hidden === 1 && !v.comments.length && !JSON.stringify(v).includes("bass enters"));
  v = await api(three, "listenComment", m1.id, 999, "The ending is an HC.");
  check("listen: after posting, all show, and a pin stays inside the recording", v.hidden === 0 && v.comments.length === 2 && v.comments[1].t === 100);
  check("listen: the map's own student sees the comments", (await api(one, "listenOpen", { asg: each.id })).comments.length === 2);
  check("listen: a student can't delete someone else's comment", /only your own/.test(await refused(api(three, "listenUncomment", v.comments[0].id))));


  const dash=await api(teacherSid,"dashboard");
  assert.equal(dash.work.filter(w=>w.pending).length,3);
  assert.ok(dash.missing.includes("Nora Newcomer"), "students who never opened the tool are listed");
  assert.ok(!dash.missing.includes("Pat Teacher"));
  check("listen: students can't grade", !!(await refused(api(one, "listenGrade", m1.id, 20, ""))) && !!(await refused(api(one, "listenOpen", { grade: m2.id }))));
  let g = await api(teacherSid, "listenGradeComment", m1.id, 12, "Check this cadence.");
  check("listen: the grading view shows the handed-in copy and the pin", g.mode === "grade" && g.map.data.tiers[0][0].label === "Verse" && g.comments.some((x) => x.kind === "grade" && x.t === 12));
  check("listen: pinned grading comments wait for the grade", !(await api(one, "listenOpen", { asg: each.id })).comments.some((x) => x.kind === "grade"));
  check("listen: grades outside the range are refused", /0 to 20/.test(await refused(api(teacherSid, "listenGrade", m1.id, 21, ""))));
  g = await api(teacherSid, "listenGrade", m1.id, 17.5, "Good ear.");
  const s = received.scores.filter((x) => x.path.includes("/lineitems/88/")).at(-1);
  check("listen: the score goes to Nexus with the comment", g.sent === "sent" && s && s.body.scoreGiven === 17.5 && s.body.scoreMaximum === 20 && s.body.comment === "Good ear.", JSON.stringify([g.sent, s && s.body]));
  h = await api(one, "listenOpen", { asg: each.id });
  check("listen: the student sees the grade, note, and pins", h.grade.score === 17.5 && h.grade.note === "Good ear." && h.comments.some((x) => x.kind === "grade"));
  check("listen: classmates never see grading comments", !JSON.stringify(await api(three, "listenOpen", { view: m1.id })).includes("Check this cadence"));

  assert.equal((await api(teacherSid,"dashboard")).work.find(w=>w.id===m1.id).pending,false);
  await api(one,"listenHandIn",m1.id);
  assert.equal((await api(teacherSid,"dashboard")).work.find(w=>w.id===m1.id).pending,true);
  fail=true;
  assert.equal((await api(teacherSid,"listenGrade",m2.id,15,"")).sent,"waiting");
  fail=false;
  assert.deepEqual((await api(teacherSid,"dashboard")).assignments[0].waiting,["Sam Student"]);
  assert.equal(await api(teacherSid,"retry"),1);
  // One published map, complete or incomplete.
  const pub = await make("Our class map", { classMap: "published", grading: "complete" });
  check("listen: nothing to open before it is published", /hasn't published/.test(await refused(api(d, "listenOpen", { asg: pub.id }))));
  const mt = await save(teacherSid, { asg: pub.id, data: map("Class map", "Intro") });
  check("listen: a student's map can't be published", !!(await refused(api(d, "listenPublish", mt.id, true))));
  await api(teacherSid, "listenPublish", mt.id, true);
  check("listen: students make no map of their own here", /isn't open/.test(await refused(save(d, { asg: pub.id, data: map("mine") }))));
  v = await api(d, "listenOpen", { asg: pub.id });
  check("listen: the published map opens read-only", v.mode === "class" && v.map.published && v.map.data.meta.title === "Class map");
  await api(d, "listenComment", mt.id, 5, "I hear strings.");

  const pq=(await api(teacherSid,"dashboard")).work.filter(w=>w.assignment_id===pub.id);
  check("listen: commenting puts the student on the grading list once", pq.length === 1, JSON.stringify(pq));
  g = await api(teacherSid, "listenOpen", { grade: pq[0].id });
  check("listen: grading shows that student's comments on the class map", g.onlyComments && g.comments.length === 1 && g.comments[0].body === "I hear strings." && g.map.data.tiers[0][0].label === "Intro");
  check("listen: points are refused where the grade is complete or incomplete", /complete or incomplete/.test(await refused(api(teacherSid, "listenGrade", pq[0].id, 5, ""))));
  await api(teacherSid,"listenGradeComment",pq[0].id,3,"Private pin");
  await api(teacherSid, "listenGrade", pq[0].id, "complete", "");
  assert.ok((await api(d,"listenOpen",{asg:pub.id})).comments.some(p=>p.body==="Private pin"));
  assert.ok(!(await api(one,"listenOpen",{asg:pub.id})).comments.some(p=>p.body==="Private pin"));
  check("listen: complete shows as 1 of 1", (await api(d, "listenOpen", { asg: pub.id })).grade.score === 1);
  await api(teacherSid, "listenUncomment", v.comments[0]?.id || (await api(teacherSid, "listenOpen", { view: mt.id })).comments[0].id);
  check("listen: an instructor can delete any comment", !(await api(teacherSid, "listenOpen", { view: mt.id })).comments.length);
  assert.equal(received.scores.at(-1).body.scoreMaximum,1);
  await api(d,"sendFeedback","",0,{text:"Help",page:"Test"});
  const [msg]=(await api(teacherSid,"dashboard")).feedback;
  await api(teacherSid,"done",msg.id);
  assert.equal((await api(teacherSid,"dashboard")).feedback[0].status,"done");
  const copy=await launch("teacher-1","copy","assignment","second");
  await assert.rejects(api(copy,"listenOpen",{map:mt.id}));
  const id=copy.route.split("/")[1];
  await api(copy,"saveActivity",{id,source:pub.id});
  const student=await launch("early","copy","assignment","second");
  const shared=await api(student,"listenOpen",{asg:id});
  assert.equal(shared.map.title,"Class map");
  assert.notEqual(shared.map.id,mt.id);
  const dashboard=await api(copy,"dashboard");
  await api(copy,"saveSettings",{title:"Production",...dashboard.presets["Music technology"]});
  assert.equal((await api(student,"bootstrap")).settings.theme,"tapedeck");
  assert.equal((await api(one,"bootstrap")).settings.theme,"keycap");
  assert.equal((await fetch(tool+"/admin")).status,403);
  const headers={"Cf-Access-Jwt-Assertion":await moodle.accessToken("admin@example.org")};
  const admin=await fetch(tool+"/admin",{headers});
  assert.match(await admin.text(),/Production/);
  const direct=session(await fetch(tool+"/admin/open",{method:"POST",headers,body:new URLSearchParams({course:copy.course}),redirect:"manual"}));
  assert.equal((await api(direct,"dashboard")).title,"Production");
  console.log("PASS course isolation, presets, copy, feedback, Access and grade retries");
}
try {
  for (let i=0;i<80;i++) {
    if (worker.exitCode!==null) throw Error("Wrangler stopped");
    try { await fetch(tool); break; } catch { await wait(250); }
  }
  await exercise();
} catch(e) {
  console.error(logs.slice(-2400));
  throw e;
} finally {
  try { process.kill(-worker.pid,"SIGTERM"); } catch {}
  await moodle.stop();
  fs.rmSync(state,{recursive:true,force:true});
}
