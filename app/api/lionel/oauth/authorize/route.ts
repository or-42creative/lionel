import { sessionCaller } from "@/lib/lionel/auth";
import { checkAuthorize, issueCode, OAuthError, verifyConsent } from "@/lib/lionel/oauth";

// האישור בדף /lionel/connect: יוצר קוד הרשאה ומחזיר את הדפדפן ל-Claude
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const viewer = await sessionCaller();
  if (!viewer) return new Response("נדרשת התחברות", { status: 401 });
  const form = await req.formData();
  const get = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : undefined);
  try {
    const { params } = await checkAuthorize({
      response_type: "code",
      client_id: get("client_id"),
      redirect_uri: get("redirect_uri"),
      code_challenge: get("code_challenge"),
      code_challenge_method: "S256",
      state: get("state"),
    });
    if (!verifyConsent(get("consent") ?? "", viewer.email, params)) return new Response("פג תוקף הדף. פתחו שוב את החיבור מ-Claude", { status: 400 });
    const back = new URL(params.redirect_uri);
    if (get("decision") === "allow") back.searchParams.set("code", await issueCode(viewer.email, params));
    else back.searchParams.set("error", "access_denied");
    if (params.state) back.searchParams.set("state", params.state);
    return Response.redirect(back.toString(), 303);
  } catch (err) {
    if (err instanceof OAuthError) return new Response(err.message, { status: 400 });
    console.error("[lionel:oauth:authorize]", (err as Error).message);
    return new Response("משהו השתבש", { status: 500 });
  }
}
