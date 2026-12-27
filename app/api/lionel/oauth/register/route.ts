import { OAuthError, registerClient } from "@/lib/lionel/oauth";

// רישום לקוח דינמי (RFC 7591): Claude נרשם לבד כשמוסיפים את המחבר
export const dynamic = "force-dynamic";

const CORS = { "access-control-allow-origin": "*" };

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return Response.json(await registerClient(body), { status: 201, headers: CORS });
  } catch (err) {
    if (err instanceof OAuthError) return Response.json({ error: err.code, error_description: err.message }, { status: err.status, headers: CORS });
    console.error("[lionel:oauth:register]", (err as Error).message);
    return Response.json({ error: "server_error" }, { status: 500, headers: CORS });
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...CORS, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type" } });
}
