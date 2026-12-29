/**
 * הסכימה של ליונל. כולה IF NOT EXISTS, ורצה לבד כששאילתה נופלת על טבלה חסרה (lib/db.ts).
 * מעודכנים רק בתוספות: לא מוחקים ולא משנים טבלה קיימת.
 */
export const SCHEMA = /* sql */ `
-- ליונל: משימות שצריך לנהל. רשימות אישיות ומשותפות בין עובדים, לפי אימייל.
-- rev עולה בכל שינוי ברשימה, כדי שהדפדפן יבדוק "השתנה משהו?" בשאילתה זעירה
-- ולא ימשוך את כל המשימות כל כמה שניות (מכסת התעבורה של Neon).
CREATE TABLE IF NOT EXISTS lionel_lists (
  id          text PRIMARY KEY,
  name        text NOT NULL,
  kind        text NOT NULL DEFAULT 'tasks',
  owner_email text NOT NULL,
  rev         bigint NOT NULL DEFAULT 1,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lionel_members (
  list_id   text NOT NULL REFERENCES lionel_lists(id) ON DELETE CASCADE,
  email     text NOT NULL,
  role      text NOT NULL DEFAULT 'editor',
  sort      integer NOT NULL DEFAULT 0,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, email)
);
CREATE INDEX IF NOT EXISTS lionel_members_email_idx ON lionel_members (email);

CREATE TABLE IF NOT EXISTS lionel_tasks (
  id             text PRIMARY KEY,
  list_id        text NOT NULL REFERENCES lionel_lists(id) ON DELETE CASCADE,
  title          text NOT NULL,
  notes          text,
  due_date       date,
  due_time       text,
  priority       smallint NOT NULL DEFAULT 0,
  recur          jsonb,
  snoozed_until  timestamptz,
  waiting_on     text,
  follow_up_date date,
  assignee_email text,
  done_at        timestamptz,
  sort           double precision NOT NULL DEFAULT 0,
  created_by     text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lionel_tasks_list_idx ON lionel_tasks (list_id, done_at);

-- ליונל: שתי סביבות (עבודה / פרטי) וארכיון. הסביבה והארכוב של רשימה הם של כל חבר לעצמו
ALTER TABLE lionel_members ADD COLUMN IF NOT EXISTS space text NOT NULL DEFAULT 'work';
ALTER TABLE lionel_members ADD COLUMN IF NOT EXISTS archived_at timestamptz;
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS archived_at timestamptz;
-- ליונל: אימוג'י לכל רשימה (משותף לכל החברים, כמו השם)
ALTER TABLE lionel_lists ADD COLUMN IF NOT EXISTS emoji text;
-- ליונל: תתי משימות (רמה אחת). תת משימה היא משימה מלאה עם תאריך משלה, ונמחקת עם האבא
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS parent_id text REFERENCES lionel_tasks(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS lionel_tasks_parent_idx ON lionel_tasks (parent_id) WHERE parent_id IS NOT NULL;
-- ליונל: דגל פולואו אפ. משימה לעשות מתישהו ולעקוב שלא תתפספס: לא ב"היום" וב"בקרוב", רק במדור משלה וברשימה שלה
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS follow_up boolean NOT NULL DEFAULT false;
-- ליונל: עוזרים. via: דרך מי נוצרה (NULL = לפני שהתחלנו לרשום). handler: איזה עוזר מטפל, ושל מי העוזר (handler_email).
-- source_url: קישור למקור. source_id: טקסט מקור ארוך (תמליל), שרק מי ששמר אותו (source_email) יכול לפתוח
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS via text;
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS handler text;
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS handler_email text;
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS source_url text;
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS source_id text;
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS source_email text;
CREATE TABLE IF NOT EXISTS lionel_sources (
  id         text PRIMARY KEY,
  email      text NOT NULL,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS lionel_task_log (
  id      bigserial PRIMARY KEY,
  task_id text NOT NULL,
  email   text NOT NULL,
  via     text NOT NULL,
  action  text NOT NULL,
  note    text,
  at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lionel_task_log_task_idx ON lionel_task_log (task_id, id DESC);
-- ליונל: היומן מחליף את ההערות. note: מה השתנה (נכתב לבד), body: מה שכתבו, pinned: נעוץ, tech: שינוי קטן, fields: אילו שדות
ALTER TABLE lionel_task_log ADD COLUMN IF NOT EXISTS body text;
ALTER TABLE lionel_task_log ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;
ALTER TABLE lionel_task_log ADD COLUMN IF NOT EXISTS tech boolean;
ALTER TABLE lionel_task_log ADD COLUMN IF NOT EXISTS fields text;
ALTER TABLE lionel_task_log ADD COLUMN IF NOT EXISTS edited_at timestamptz;
ALTER TABLE lionel_task_log ADD COLUMN IF NOT EXISTS ref text;
CREATE UNIQUE INDEX IF NOT EXISTS lionel_task_log_ref_idx ON lionel_task_log (task_id, ref) WHERE ref IS NOT NULL;
-- ההערות שהיו: שורה נעוצה ביומן, מילה במילה. העמודה notes נשארת כגיבוי, ולא נקראת יותר
INSERT INTO lionel_task_log (task_id, email, via, action, body, pinned, at, ref)
  SELECT t.id, t.created_by, COALESCE(t.via, 'manual'), 'note', t.notes, true, t.created_at, 'notes' FROM lionel_tasks t WHERE t.notes IS NOT NULL AND btrim(t.notes) <> ''
  ON CONFLICT DO NOTHING;
-- מי מטפל: כמה שרוצים (me = האדם עצמו). NULL = פתוחה לכולם. של מי הבחירה: handler_email
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS handlers text[];
UPDATE lionel_tasks SET handlers = ARRAY[handler] WHERE handler IS NOT NULL AND handlers IS NULL;
-- ממתי מחכים לתשובה, ומשימת המשך של איזו משימה
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS waiting_since timestamptz;
UPDATE lionel_tasks t SET waiting_since = (SELECT max(g.at) FROM lionel_task_log g WHERE g.task_id = t.id AND g.note LIKE '%מחכה ל%')
  WHERE t.waiting_on IS NOT NULL AND t.waiting_since IS NULL;
ALTER TABLE lionel_tasks ADD COLUMN IF NOT EXISTS continues_id text REFERENCES lionel_tasks(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS lionel_tasks_continues_idx ON lionel_tasks (continues_id) WHERE continues_id IS NOT NULL;

-- ליונל: חיבור ל-Claude (MCP) עם OAuth. קודים ואסימונים נשמרים רק כגיבוב
CREATE TABLE IF NOT EXISTS lionel_oauth_clients (
  client_id     text PRIMARY KEY,
  name          text,
  redirect_uris jsonb NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS lionel_oauth_codes (
  code_hash      text PRIMARY KEY,
  client_id      text NOT NULL,
  email          text NOT NULL,
  redirect_uri   text NOT NULL,
  code_challenge text NOT NULL,
  expires_at     timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS lionel_oauth_tokens (
  token_hash text PRIMARY KEY,
  kind       text NOT NULL,
  client_id  text NOT NULL,
  email      text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lionel_oauth_tokens_email_idx ON lionel_oauth_tokens (email);

-- ליונל: יומן של מה שסומן כבוצע (גם משימות חוזרות), לרשימת "בוצעו" ולדשבורד. prev שומר את המצב הקודם לביטול
CREATE TABLE IF NOT EXISTS lionel_done_log (
  id       bigserial PRIMARY KEY,
  task_id  text NOT NULL,
  email    text NOT NULL,
  done_at  timestamptz NOT NULL DEFAULT now(),
  prev     jsonb
);
CREATE INDEX IF NOT EXISTS lionel_done_log_email_idx ON lionel_done_log (email, done_at DESC);
-- "לא יקרה": המשימה (או המופע של היום) נסגרה בלי שבוצעה. נשארת ברשימה, ולא נספרת
ALTER TABLE lionel_tasks    ADD COLUMN IF NOT EXISTS wont boolean NOT NULL DEFAULT false;
ALTER TABLE lionel_done_log ADD COLUMN IF NOT EXISTS wont boolean NOT NULL DEFAULT false;

-- ליונל: העברת משימה לחבר צוות. המשימה נשארת אצל השולח עד שהצד השני מאשר
CREATE TABLE IF NOT EXISTS lionel_handoffs (
  id          bigserial PRIMARY KEY,
  task_id     text NOT NULL,
  from_email  text NOT NULL,
  to_email    text NOT NULL,
  title       text NOT NULL,
  notes       text,
  due_date    text,
  message     text,
  status      text NOT NULL DEFAULT 'pending',
  reply       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);
CREATE INDEX IF NOT EXISTS lionel_handoffs_to_idx ON lionel_handoffs (to_email, status);
CREATE INDEX IF NOT EXISTS lionel_handoffs_from_idx ON lionel_handoffs (from_email, status);

-- ליונל: חלון ההתראות (בקשות העברה ותשובות עליהן)
CREATE TABLE IF NOT EXISTS lionel_notifications (
  id          bigserial PRIMARY KEY,
  email       text NOT NULL,
  kind        text NOT NULL,
  actor_email text,
  handoff_id  bigint,
  title       text,
  message     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE INDEX IF NOT EXISTS lionel_notifications_email_idx ON lionel_notifications (email, created_at DESC);

-- ליונל, מצב גיימינג: מי הדליק אותו, ויומן הפרסים (היתרות הן סכום היומן).
-- ref: done:<מזהה ביומן הסימונים> או ch:<תאריך>:<אתגר>. ייחודי, כדי שפרס לא יינתן פעמיים
CREATE TABLE IF NOT EXISTS lionel_game_profiles (
  email      text PRIMARY KEY,
  enabled    boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS lionel_game_ledger (
  id         bigserial PRIMARY KEY,
  email      text NOT NULL,
  kind       text NOT NULL,
  ref        text NOT NULL,
  xp         integer NOT NULL DEFAULT 0,
  diamonds   integer NOT NULL DEFAULT 0,
  gems       integer NOT NULL DEFAULT 0,
  meta       jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email, ref)
);
CREATE INDEX IF NOT EXISTS lionel_game_ledger_email_idx ON lionel_game_ledger (email, created_at DESC);

-- ליונל גיימינג: מה שקנו בחנות (או זכו בו בתיבה), ומה לובשים עכשיו
CREATE TABLE IF NOT EXISTS lionel_game_owned (
  email      text NOT NULL,
  kind       text NOT NULL,
  item_id    text NOT NULL,
  source     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (email, kind, item_id)
);
ALTER TABLE lionel_game_profiles ADD COLUMN IF NOT EXISTS frame text;
ALTER TABLE lionel_game_profiles ADD COLUMN IF NOT EXISTS badge text;
ALTER TABLE lionel_game_profiles ADD COLUMN IF NOT EXISTS title text;
-- ליונל גיימינג: האווטאר. props = אביזרים לבושים, מופרדים בפסיק (אחד לכל מקום)
ALTER TABLE lionel_game_profiles ADD COLUMN IF NOT EXISTS avatar text;
ALTER TABLE lionel_game_profiles ADD COLUMN IF NOT EXISTS bg text;
ALTER TABLE lionel_game_profiles ADD COLUMN IF NOT EXISTS props text;

-- ליונל גיימינג: התיק. שיקויים והקפאות רצף שיצאו מתיבות. used_at = נוצל (שיקוי: נשתה, הקפאה: הצילה את used_for)
CREATE TABLE IF NOT EXISTS lionel_game_items (
  id           bigserial PRIMARY KEY,
  email        text NOT NULL,
  item         text NOT NULL,
  source       text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  used_at      timestamptz,
  active_from  timestamptz,
  active_until timestamptz,
  used_for     date
);
CREATE INDEX IF NOT EXISTS lionel_game_items_email_idx ON lionel_game_items (email, used_at);

-- ליונל: הדוגמאות בשורת ההוספה ("למשל..."), לכל סביבה. עורכים בניהול
CREATE TABLE IF NOT EXISTS lionel_examples (
  id         serial PRIMARY KEY,
  space      text NOT NULL DEFAULT 'work',
  text       text NOT NULL,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO lionel_examples (space, text)
SELECT * FROM (VALUES
  ('work', 'לתקן את הקיר שדפקתי בו את הראש'),
  ('work', 'לשלוח ללקוחה מייל התנצלות על ניבולי הפה'),
  ('work', 'להזמין המבורגר לערב כי היום הזה הולך לשם'),
  ('private', 'להאכיל את הדג'),
  ('private', 'להכין מרק רגל'),
  ('private', 'לעשות עמידת ידיים'),
  ('private', 'להתחיל דיאטה')
) AS v(space, text)
WHERE NOT EXISTS (SELECT 1 FROM lionel_examples);

-- ליונל: אנשים וארגונים (lib/lionel/identity.ts).
-- כל אדם תמיד עם מרחב פרטי. ארגון לא חובה. "עבודה" = הארגון. הזיהוי נשאר לפי אימייל.
CREATE TABLE IF NOT EXISTS lionel_users (
  email        text PRIMARY KEY,
  name         text,
  image        text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz
);
-- איך נכנס: google, apple
CREATE TABLE IF NOT EXISTS lionel_identities (
  provider   text NOT NULL,
  subject    text NOT NULL,
  email      text NOT NULL REFERENCES lionel_users(email) ON DELETE CASCADE ON UPDATE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, subject)
);
CREATE TABLE IF NOT EXISTS lionel_orgs (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- role: owner / admin / member. status: active / removed (מי שהוצא לא חוזר לבד לפי דומיין)
CREATE TABLE IF NOT EXISTS lionel_org_members (
  org_id    text NOT NULL REFERENCES lionel_orgs(id) ON DELETE CASCADE,
  email     text NOT NULL,
  role      text NOT NULL DEFAULT 'member',
  status    text NOT NULL DEFAULT 'active',
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, email)
);
CREATE INDEX IF NOT EXISTS lionel_org_members_email_idx ON lionel_org_members (email);
-- הצטרפות אוטומטית לפי הדומיין של האימייל
CREATE TABLE IF NOT EXISTS lionel_org_domains (
  domain    text PRIMARY KEY,
  org_id    text NOT NULL REFERENCES lionel_orgs(id) ON DELETE CASCADE,
  auto_join boolean NOT NULL DEFAULT true
);
-- קישור הזמנה לארגון. נשמר רק גיבוב של הקוד
CREATE TABLE IF NOT EXISTS lionel_org_invites (
  token_hash text PRIMARY KEY,
  org_id     text NOT NULL REFERENCES lionel_orgs(id) ON DELETE CASCADE,
  created_by text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- מפתחות קטנים של ליונל (תזמון סנכרון, מצב קריאה בלבד במעבר)
CREATE TABLE IF NOT EXISTS lionel_meta (
  key        text PRIMARY KEY,
  value      text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ההתחברות של ליונל (גוגל). בעוגייה קוד אקראי, כאן רק הגיבוב
CREATE TABLE IF NOT EXISTS lionel_sessions (
  token_hash text PRIMARY KEY,
  email      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS lionel_sessions_email_idx ON lionel_sessions (email);
-- מי שהארגון שלו חסם: לא נכנס עם אסימון ישן
ALTER TABLE lionel_users ADD COLUMN IF NOT EXISTS disabled_at timestamptz;
`;
