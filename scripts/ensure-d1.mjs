// Deploy helper (CI only): find or create the D1 database and write its id into wrangler.jsonc.
// node scripts/ensure-d1.mjs                 the test database (listening-map-test, placeholder __D1_ID__)
// node scripts/ensure-d1.mjs production      the production database (listening-map, placeholder __D1_ID_PROD__)
// Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const PROD = process.argv[2] === "production";
if (process.argv[2] && !PROD) throw new Error(`Unknown copy "${process.argv[2]}": use no argument (sandbox) or production.`);
const NAME = PROD ? "listening-map" : "listening-map-test";
const SLOT = PROD ? "__D1_ID_PROD__" : "__D1_ID__";
const run = (args) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

let id = JSON.parse(run(["d1", "list", "--json"])).find((d) => d.name === NAME)?.uuid;
if (!id) {
  const out = run(["d1", "create", NAME]);
  id = out.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/)?.[0];
  if (!id) throw new Error("Could not read the new database id:\n" + out);
  console.log(`Created D1 database ${NAME}`);
} else {
  console.log(`Using D1 database ${NAME}`);
}
const cfg = readFileSync("wrangler.jsonc", "utf8").replace(SLOT, id);
writeFileSync("wrangler.jsonc", cfg);
