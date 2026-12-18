import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { context, UserError, type Ctx } from "./auth";
import { dashboard, retry } from "./console";
import { saveActivity, saveSettings, sendFeedback, done } from "./activities";
import { listenHome, listenOpen, listenClass, listenSave, listenDelete, listenHandIn, listenComment,
  listenUncomment, listenPublish, listenGrade, listenGradeComment } from "./listening";

const handlers:Record<string,(c:Ctx,...args:any[])=>Promise<unknown>> = {
  listenHome, listenOpen, listenClass, listenSave, listenDelete, listenHandIn, listenComment,
  listenUncomment, listenPublish, listenGrade, listenGradeComment, dashboard, retry,
  saveActivity, saveSettings, sendFeedback, done,
  bootstrap: async c=>({role:c.user.role,settings:JSON.parse(c.course.settings),title:c.course.title})
};
export function mountApi(app:Hono<any>) {
  app.post("/api/:fn",bodyLimit({maxSize:800000}),async c=>{
    c.header("Cache-Control","no-store");
    const ctx = await context(c.env,c.req.header("X-LM-Session"));
    if (!ctx || ctx.course.id!==c.req.header("X-LM-Course")) return c.json({ok:false,error:"Reopen Listening Map from Nexus to sign in."},401);
    const fn = c.req.param("fn");
    if (!Object.hasOwn(handlers,fn)) return c.notFound();
    const args = await c.req.json().catch(()=>null);
    if (!Array.isArray(args) || args.length>8) return c.json({ok:false,error:"Invalid request."},400);
    try {
      return c.json({ok:true,v:await handlers[fn](ctx,...args)});
    } catch(e) {
      if (e instanceof UserError) return c.json({ok:false,error:e.message},400);
      throw e;
    }
  });
}
