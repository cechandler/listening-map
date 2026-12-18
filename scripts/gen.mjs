import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
const root = process.cwd();
// Theme ids: "studio" is the base look in styles.css; every other theme is src/client/themes/<id>.css.
export function themeIds() {
  return ["studio", ...fs.readdirSync(path.join(root, "src/client/themes")).filter(f => f.endsWith(".css")).map(f => f.slice(0, -4)).sort()];
}

// Scopes a theme's CSS to :root[data-skin="<id>"], so a theme is written as plain CSS but only applies when chosen.
// Handles rule lists, @media and @supports blocks (scoped inside), and @keyframes and @font-face (left as they are).
export function scopeCss(css, id) {
  const pre = `:root[data-skin="${id}"]`;
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const scopeSel = sel => splitTop(sel, ",").map(s => {
    s = s.trim();
    if (!s) return s;
    if (/^:root\b/.test(s)) return pre + s.slice(5);
    if (/^html\b/.test(s)) return pre + s.slice(4);
    return pre + " " + s;
  }).join(",");
  let out = "", i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) { out += css.slice(i); break; }
    const head = css.slice(i, open).trim();
    const close = matchBrace(css, open);
    const body = css.slice(open + 1, close);
    if (/^@(media|supports|container)\b/.test(head)) out += `${head}{${scopeCss(body, id)}}\n`;
    else if (head.startsWith("@")) out += `${head}{${body}}\n`;
    else out += `${scopeSel(head)}{${body.trim().replace(/\s*\n\s*/g, " ")}}\n`;
    i = close + 1;
  }
  return out;
}
function matchBrace(s, open) {
  let depth = 0;
  for (let j = open; j < s.length; j++) {
    if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return j;
  }
  throw new Error("Unbalanced braces in theme CSS");
}
function splitTop(s, sep) {
  const parts = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === sep && depth === 0) { parts.push(cur); cur = ""; } else cur += ch;
  }
  parts.push(cur);
  return parts;
}
const read = f => fs.readFileSync("src/client/"+f,"utf8");
const ids = [...read("looks.js").matchAll(/\{id: '([a-z]+)'/g)].map(m => m[1]).sort().join();
if (ids !== themeIds().sort().join()) throw new Error("Theme files and looks.js disagree");
const themes = themeIds().slice(1).map(t=>scopeCss(read("themes/"+t+".css"),t));
const css = [read("styles.css"),read("course.css"),...themes].join("\n");
const js = ["looks","harmony-engine","links","harmony","console","course","app"]
  .map(f=>read(f+".js").replace(/^export const Theory/m,"const Theory")).join("\n");
new Function(js);
const hash = createHash("sha256").update(js).digest("hex").slice(0,16);
const shell = read("shell.html").replace("/*@@STYLES@@*/",()=>css);
const session = read("session.js").replace("@@HASH@@",hash);
fs.mkdirSync("src/gen",{recursive:true});
const values = {LISTEN_JS:js, LISTEN_SHELL:shell, LISTEN_HASH:hash, SESSION:session};
fs.writeFileSync("src/gen/listen.js",Object.entries(values).map(([k,v])=>"export const "+k+" = "+JSON.stringify(v)+";").join("\n"));
fs.writeFileSync("src/gen/listen.d.ts",Object.keys(values).map(k=>"export declare const "+k+": string;").join("\n"));
