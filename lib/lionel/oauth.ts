/**
 * OAuth קטן לחיבור Claude לליונל (MCP). לפי מה ש-Claude מצפה ממחבר מרוחק:
 * רישום לקוח דינמי, קוד הרשאה עם PKCE (S256), אסימון גישה ואסימון רענון.
 * האדם מאשר בדף /lionel/connect, אחרי התחברות רגילה. קודים ואסימונים נשמרים רק כגיבוב.
 */
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { q } from "./db";
import { newSecret, sha256 } from "./auth";

export const ACCESS_TTL_S = 7 * 24 * 3600;
const REFRESH_TTL_S = 90 * 24 * 3600;
const CODE_TTL_S = 5 * 60;

export class OAuthError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/** כתובות חזרה מותרות: https, או localhost (ל-Claude Code ולכלים במחשב) */
function validRedirect(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.hash) return false;
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    return false;
  }
}

export async function registerClient(body: { client_name?: unknown; redirect_uris?: unknown }) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (!uris.length || uris.length > 10 || !uris.every(validRedirect)) throw new OAuthError("invalid_redirect_uri", "redirect_uris חסר או לא תקין");
  const name = typeof body.client_name === "string" ? body.client_name.slice(0, 100) : null;
  const client_id = `lionel-${randomUUID()}`;
  await q(`INSERT INTO lionel_oauth_clients (client_id, name, redirect_uris) VALUES ($1, $2, $3)`, [client_id, name, JSON.stringify(uris)]);
  return {
    client_id,
    client_name: name ?? undefined,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    client_id_issued_at: Math.floor(Date.now() / 1000),
  };
}

export async function getClient(clientId: string): Promise<{ client_id: string; name: string | null; redirect_uris: string[] } | null> {
  const rows = await q<{ client_id: string; name: string | null; redirect_uris: string[] }>(
    `SELECT client_id, name, redirect_uris FROM lionel_oauth_clients WHERE client_id = $1`,
    [clientId],
  );
  return rows[0] ?? null;
}

export type AuthorizeParams = { client_id: string; redirect_uri: string; code_challenge: string; state: string };

/** בדיקת בקשת ההרשאה לפני שמציגים את דף האישור */
export async function checkAuthorize(p: Partial<Record<string, string>>): Promise<{ params: AuthorizeParams; clientName: string | null }> {
  if (p.response_type !== "code") throw new OAuthError("unsupported_response_type", "response_type חייב להיות code");
  const client = p.client_id ? await getClient(p.client_id) : null;
  if (!client) throw new OAuthError("invalid_client", "הלקוח לא רשום");
  if (!p.redirect_uri || !client.redirect_uris.includes(p.redirect_uri)) throw new OAuthError("invalid_request", "כתובת החזרה לא רשומה ללקוח");
  if (!p.code_challenge || p.code_challenge_method !== "S256") throw new OAuthError("invalid_request", "נדרש PKCE עם S256");
  return {
    params: { client_id: client.client_id, redirect_uri: p.redirect_uri, code_challenge: p.code_challenge, state: p.state ?? "" },
    clientName: client.name,
  };
}

/** חתימה על טופס האישור, כדי שאתר אחר לא יוכל לשלוח אותו בשם מי שמחובר */
export function consentToken(email: string, p: AuthorizeParams): string {
  const secret = process.env.AUTH_SECRET ?? "";
  if (!secret) throw new Error("AUTH_SECRET missing");
  const ts = Math.floor(Date.now() / 1000);
  const mac = createHmac("sha256", secret).update(`${ts}|${email}|${p.client_id}|${p.redirect_uri}|${p.code_challenge}|${p.state}`).digest("base64url");
  return `${ts}.${mac}`;
}

export function verifyConsent(token: string, email: string, p: AuthorizeParams): boolean {
  const [tsStr, mac] = (token ?? "").split(".");
  const ts = Number(tsStr);
  if (!ts || !mac || Date.now() / 1000 - ts > 15 * 60) return false;
  const secret = process.env.AUTH_SECRET ?? "";
  const expect = createHmac("sha256", secret).update(`${ts}|${email}|${p.client_id}|${p.redirect_uri}|${p.code_challenge}|${p.state}`).digest("base64url");
  const a = Buffer.from(mac);
  const b = Buffer.from(expect);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function issueCode(email: string, p: AuthorizeParams): Promise<string> {
  const code = newSecret();
  await q(`DELETE FROM lionel_oauth_codes WHERE expires_at < now()`);
  await q(
    `INSERT INTO lionel_oauth_codes (code_hash, client_id, email, redirect_uri, code_challenge, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(secs => $6))`,
    [sha256(code), p.client_id, email, p.redirect_uri, p.code_challenge, CODE_TTL_S],
  );
  return code;
}

async function issueTokens(clientId: string, email: string) {
  const access = newSecret();
  const refresh = newSecret();
  await q(
    `INSERT INTO lionel_oauth_tokens (token_hash, kind, client_id, email, expires_at) VALUES
     ($1, 'access', $3, $4, now() + make_interval(secs => $5)),
     ($2, 'refresh', $3, $4, now() + make_interval(secs => $6))`,
    [sha256(access), sha256(refresh), clientId, email, ACCESS_TTL_S, REFRESH_TTL_S],
  );
  await q(`DELETE FROM lionel_oauth_tokens WHERE expires_at < now()`);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: "lionel" };
}

export async function exchangeToken(form: URLSearchParams) {
  const grant = form.get("grant_type");
  const clientId = form.get("client_id") ?? "";
  if (grant === "authorization_code") {
    const code = form.get("code") ?? "";
    const verifier = form.get("code_verifier") ?? "";
    const rows = await q<{ client_id: string; email: string; redirect_uri: string; code_challenge: string }>(
      `DELETE FROM lionel_oauth_codes WHERE code_hash = $1 AND expires_at > now() RETURNING client_id, email, redirect_uri, code_challenge`,
      [sha256(code)],
    );
    const c = rows[0];
    if (!c) throw new OAuthError("invalid_grant", "הקוד לא תקין או שפג תוקפו");
    if (clientId && clientId !== c.client_id) throw new OAuthError("invalid_grant", "הקוד שייך ללקוח אחר");
    if ((form.get("redirect_uri") ?? c.redirect_uri) !== c.redirect_uri) throw new OAuthError("invalid_grant", "כתובת החזרה לא תואמת");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    if (!verifier || challenge !== c.code_challenge) throw new OAuthError("invalid_grant", "PKCE לא תואם");
    return issueTokens(c.client_id, c.email);
  }
  if (grant === "refresh_token") {
    const rows = await q<{ client_id: string; email: string }>(
      `DELETE FROM lionel_oauth_tokens WHERE token_hash = $1 AND kind = 'refresh' AND expires_at > now() RETURNING client_id, email`,
      [sha256(form.get("refresh_token") ?? "")],
    );
    const r = rows[0];
    if (!r) throw new OAuthError("invalid_grant", "אסימון הרענון לא תקין");
    if (clientId && clientId !== r.client_id) throw new OAuthError("invalid_grant", "האסימון שייך ללקוח אחר");
    return issueTokens(r.client_id, r.email);
  }
  throw new OAuthError("unsupported_grant_type", "grant_type לא נתמך");
}

/** ניתוק Claude: מוחק את כל האסימונים של האדם */
export async function revokeAll(email: string) {
  await q(`DELETE FROM lionel_oauth_tokens WHERE email = $1`, [email]);
}

/** הכתובת הציבורית של ליונל: LIONEL_PUBLIC_ORIGIN, ובלעדיו לפי הבקשה */
export function originOf(req: Request): string {
  const env = process.env.LIONEL_PUBLIC_ORIGIN;
  if (env) return env.replace(/\/$/, "");
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/lionel/connect`,
    token_endpoint: `${origin}/api/lionel/oauth/token`,
    registration_endpoint: `${origin}/api/lionel/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["lionel"],
  };
}

export function resourceMetadata(origin: string) {
  return {
    resource: `${origin}/api/lionel/mcp`,
    authorization_servers: [origin],
    scopes_supported: ["lionel"],
    bearer_methods_supported: ["header"],
    resource_name: "ליונל",
  };
}
