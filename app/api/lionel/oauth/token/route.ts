import { exchangeToken, OAuthError } from "@/lib/lionel/oauth";

// החלפת קוד הרשאה או אסימון רענון באסימון גישה
export const dynamic = "force-dynamic";

const HEADERS = { "access-control-allow-origin": "*", "cache-control": "no-store" };

export async function POST(req: Request) {
  try {
    const type = req.headers.get("content-type") ?? "";
    const form = type.includes("application/json")
      ? new URLSearchParams(Object.entries((await req.json()) as Record<string, string>).map(([k, v]) => [k, String(v)]))
      : new URLSearchParams(await req.text());
    return Response.json(await exchangeToken(form), { headers: HEADERS });
  } catch (err) {
    if (err instanceof OAuthError) return Response.json({ error: err.code, error_description: err.message }, { status: err.status, headers: HEADERS });
    console.error("[lionel:oauth:token]", (err as Error).message);
    return Response.json({ error: "server_error" }, { status: 500, headers: HEADERS });
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: { ...HEADERS, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type, authorization" } });
}
