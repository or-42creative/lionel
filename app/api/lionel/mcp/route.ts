import { oauthCaller, oauthClientName } from "@/lib/lionel/auth";
import { handleRpc } from "@/lib/lionel/mcp";
import { originOf } from "@/lib/lionel/oauth";

/**
 * שרת ה-MCP של ליונל, לחיבור ב-Claude: Settings > Connectors > Add custom connector,
 * עם הכתובת https://<הכתובת שלכם>/api/lionel/mcp. ההתחברות ב-OAuth.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type, authorization, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id",
};

function unauthorized(req: Request) {
  const meta = `${originOf(req)}/.well-known/oauth-protected-resource`;
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "נדרשת התחברות לליונל" } },
    { status: 401, headers: { ...CORS, "www-authenticate": `Bearer resource_metadata="${meta}"` } },
  );
}

export async function POST(req: Request) {
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim();
  const email = token ? await oauthCaller(token) : null;
  if (!email) return unauthorized(req);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers: CORS });
  }
  const client = await oauthClientName(token!);
  const msgs = Array.isArray(body) ? body : [body];
  const out = (await Promise.all(msgs.map((m) => handleRpc(email, m, client)))).filter(Boolean);
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return Response.json(Array.isArray(body) ? out : out[0], { headers: CORS });
}

// אין זרם מהשרת: GET לא נתמך (כך מצפה המפרט מ-Streamable HTTP בלי SSE)
export function GET() {
  return new Response(null, { status: 405, headers: { ...CORS, allow: "POST" } });
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { ...CORS, allow: "POST" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST, GET, DELETE" } });
}
