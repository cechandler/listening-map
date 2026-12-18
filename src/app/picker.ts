import { page, esc } from "course-tool-lti/html";
import type { Session } from "course-tool-lti/gateway";
import { isInstructor } from "course-tool-lti/lti";

export async function pickerItems(_env: unknown, s: Session) {
  return isInstructor(s.roles) ? [
    { id:"assignment", title:"Listening assignment", graded:true, custom:{ kind:"assignment" } },
    { id:"maps", title:"Listening maps", graded:false, custom:{ kind:"maps" } },
  ] : [];
}
export async function pickerPage(env: unknown, s: Session, sid: string) {
  const items = await pickerItems(env,s);
  return page("Listening Map", `<h1>Listening Map</h1>${items.map(i =>
    `<form method="post" action="/lti/deeplink/return"><input type="hidden" name="s" value="${esc(sid)}">
    <button name="item" value="${i.id}">${i.title}</button>
    ${i.graded ? '<label>Gradebook points <input name="points" type="number" min="1" max="1000" value="10" required></label>' : 'Ungraded'}</form>`
  ).join("") || "Only instructors can select content."}`);
}
