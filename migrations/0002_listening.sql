CREATE TABLE courses (
  id TEXT PRIMARY KEY, iss TEXT NOT NULL, context_id TEXT NOT NULL, title TEXT NOT NULL,
  settings TEXT NOT NULL, archived INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL,
  UNIQUE (iss, context_id)
);
CREATE TABLE enrollments (
  course_id TEXT NOT NULL, user_id INTEGER NOT NULL, role TEXT NOT NULL,
  first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, PRIMARY KEY(course_id,user_id)
);
CREATE TABLE activities (
  id TEXT PRIMARY KEY, course_id TEXT NOT NULL, link_id TEXT NOT NULL,
  kind TEXT NOT NULL, title TEXT NOT NULL, settings TEXT NOT NULL DEFAULT '{}',
  archived INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  UNIQUE(course_id,link_id)
);
CREATE TABLE feedback (
  id TEXT PRIMARY KEY, course_id TEXT NOT NULL, user_id INTEGER NOT NULL, kind TEXT NOT NULL,
  text TEXT NOT NULL, page TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', created_at INTEGER NOT NULL
);
CREATE INDEX feedback_course ON feedback(course_id,created_at);
CREATE TABLE audit (
  id INTEGER PRIMARY KEY, course_id TEXT NOT NULL, user_id INTEGER NOT NULL,
  at INTEGER NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL
);
CREATE TABLE listening_maps (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  assignment_id TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '',
  rev INTEGER NOT NULL DEFAULT 1,
  handed TEXT NOT NULL DEFAULT '',
  handed_at INTEGER NOT NULL DEFAULT 0,
  handed_n INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0,
  score REAL,
  max REAL,
  note TEXT NOT NULL DEFAULT '',
  graded_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX listening_maps_user ON listening_maps (course_id, user_id);
CREATE UNIQUE INDEX listening_maps_asg ON listening_maps (course_id, assignment_id, user_id) WHERE assignment_id != '';
-- Comments pinned to a moment (t, seconds from the start). kind 'grade': the instructor's, returned with the grade;
-- 'class': on a map shared with the class.
CREATE TABLE listening_comments (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  map_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  t REAL NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX listening_comments_map ON listening_comments (course_id, map_id, t);
