import type { Hono } from "hono";
import { randomId } from "course-tool-lti/lti";
import { LISTEN_SHELL, LISTEN_JS, SESSION, LISTEN_HASH } from "../gen/listen.js";

export function mountPages(app: Hono<any>) {
  app.get("/static/" + LISTEN_HASH + "/app.js", c => c.body(LISTEN_JS, 200, {
    "Content-Type": "text/javascript; charset=utf-8",
    "Cache-Control": "public,max-age=31536000,immutable",
  }));
  for (const path of ["/c/:course", "/c/:course/console"]) {
    app.get(path, c => {
      const nonce = randomId();
      const html = LISTEN_SHELL.replace("<!--@@SCRIPTS@@-->", () => `<script nonce="${nonce}">${SESSION}</script>`);
      return c.html(html, 200, {
        "Cache-Control": "no-store",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Content-Security-Policy": `script-src 'nonce-${nonce}' 'strict-dynamic'; object-src 'none'; base-uri 'none'`,
      });
    });
  }
}
