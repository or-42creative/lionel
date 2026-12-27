import pg, { Pool } from "pg";

// עמודות DATE מוחזרות כמחרוזת 'YYYY-MM-DD' ולא כאובייקט Date,
// אחרת אזור הזמן של השרת יכול להזיז ימי הולדת ביום אחד.
pg.types.setTypeParser(1082, (value: string) => value);

const connectionString =
  process.env.DATABASE_URL ||
  process.env.POSTGRES_URL ||
  process.env.POSTGRES_PRISMA_URL ||
  "";

export const dbConfigured = Boolean(connectionString);

const needsSsl =
  dbConfigured &&
  !/localhost|127\.0\.0\.1/.test(connectionString) &&
  !/sslmode=disable/.test(connectionString);

// שומרים pool יחיד גם בין hot-reloads בפיתוח וגם בין קריאות בסרברלס
const globalForDb = globalThis as unknown as { __pool?: Pool };

function getPool(): Pool {
  if (!globalForDb.__pool) {
    globalForDb.__pool = new Pool({
      connectionString,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 4,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 8_000,
    });
    globalForDb.__pool.on("error", (err) => {
      console.error("[db] idle client error:", err.message);
    });
  }
  return globalForDb.__pool;
}

/**
 * הסכימה מיישרת את עצמה.
 *
 * כשנוסף פיצ'ר שדורש טבלה או עמודה חדשה, הפרודקשן היה נשבר עד שמישהו
 * נזכר ללחוץ על ההתקנה בפאנל. במקום זה: שאילתה שנופלת בגלל טבלה או
 * עמודה חסרה מריצה את ה-DDL (שכולו IF NOT EXISTS) ומנסה פעם אחת שוב.
 * המסלול התקין לא משלם על זה כלום.
 */
const globalForSchema = globalThis as unknown as { __schema?: Promise<void> };

function isMissingSchema(err: unknown): boolean {
  const message = (err as Error)?.message ?? "";
  return /relation .* does not exist|column .* does not exist/i.test(message);
}

async function ensureSchema(): Promise<void> {
  if (!globalForSchema.__schema) {
    const { SCHEMA } = await import("./schema");
    globalForSchema.__schema = getPool()
      .query(SCHEMA)
      .then(() => undefined)
      .catch((err) => {
        // כישלון לא ננעל לתמיד — הבקשה הבאה תנסה שוב
        globalForSchema.__schema = undefined;
        throw err;
      });
  }
  return globalForSchema.__schema;
}

/** שאילתה רגילה — זורקת שגיאה אם משהו נכשל. */
export async function q<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (!dbConfigured) throw new Error("DATABASE_URL is not configured");
  try {
    const res = await getPool().query(text, params);
    return res.rows as T[];
  } catch (err) {
    if (!isMissingSchema(err)) throw err;
    console.warn("[db] schema behind, applying migrations:", (err as Error).message);
    await ensureSchema();
    const res = await getPool().query(text, params);
    return res.rows as T[];
  }
}

/**
 * שאילתה סלחנית — אם אין DB או שהשאילתה נכשלה, מחזירה את ברירת המחדל.
 * מאפשר לאתר להיראות ולעבוד גם לפני שחיברנו מסד נתונים.
 */
export async function qSafe<T>(
  text: string,
  params: unknown[],
  fallback: T[],
): Promise<{ rows: T[]; ok: boolean }> {
  if (!dbConfigured) return { rows: fallback, ok: false };
  try {
    const rows = await q<T>(text, params);
    return { rows, ok: true };
  } catch (err) {
    console.error("[db] query failed:", (err as Error).message);
    return { rows: fallback, ok: false };
  }
}
