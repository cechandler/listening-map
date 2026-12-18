-- Tables the package uses. A new course tool copies this file as its first migration, then adds its own tables in later
-- ones. Theory Lab made the same tables in its migrations 0001 and 0002.

-- Tool signing key, made by the Worker on first use. The private half never leaves D1.
CREATE TABLE tool_keys (
  id TEXT PRIMARY KEY,
  kid TEXT NOT NULL,
  private_jwk TEXT NOT NULL,
  public_jwk TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- One row per OIDC login, used once by the launch that follows it.
CREATE TABLE oidc_state (
  state TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  iss TEXT NOT NULL,
  client_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Short sessions after a verified launch. Keyed by a random id passed in forms, not cookies,
-- because Moodle may open the tool in an iframe where third-party cookies are blocked.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

-- Test diagnostics only: what each launch carried. sub is stored hashed.
CREATE TABLE launch_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ok INTEGER NOT NULL,
  message_type TEXT,
  roles TEXT,
  sub_hash TEXT,
  has_name INTEGER,
  has_email INTEGER,
  context_id TEXT,
  resource_link_id TEXT,
  custom TEXT,
  ags TEXT,
  cookie_returned INTEGER,
  in_iframe_hint TEXT,
  note TEXT
);

-- People, by LTI issuer and sub. Never store names or emails.
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  iss TEXT NOT NULL,
  sub TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (iss, sub)
);

-- Small per-course values. The package keeps each graded activity's line item here under "grade:<what>".
CREATE TABLE kv (
  course_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (course_id, key)
);

-- Scores on their way to the Nexus gradebook. last_error '' means Nexus has the score.
CREATE TABLE grade_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  what TEXT NOT NULL,
  lineitem TEXT NOT NULL,
  score REAL NOT NULL,
  max REAL NOT NULL,
  t INTEGER NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  UNIQUE (course_id, user_id, what)
);
