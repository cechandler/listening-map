import { gradeQueue } from "course-tool-lti/grades";
import { accessToken } from "../platforms";
import { one } from "./db";
import type { Ctx } from "./auth";

export const queue = gradeQueue<Ctx>({
  accessToken,
  async gradedSub(c,iss,userId) {
    const student = await one<{sub:string}>(c.db,`SELECT u.sub FROM users u JOIN enrollments e ON e.user_id=u.id
      WHERE e.course_id=? AND e.role='student' AND u.id=? AND u.iss=?`,c.course.id,userId,iss);
    return student?.sub ?? null;
  }
});
export async function linked(c:Ctx,id:string) { return !!(await queue.targets(c))["asg:"+id]; }
export function sendGrade(c:Ctx,id:string,uid:number,score:number,max:number,note:string) {
  return queue.grade(c,"asg:"+id,score,max,note.slice(0,1000),uid,true);
}
