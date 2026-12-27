import { cookies } from "next/headers";
import { endSession, SESSION_COOKIE } from "@/lib/lionel/session";
import { originOf } from "@/lib/lionel/oauth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  await endSession((await cookies()).get(SESSION_COOKIE)?.value);
  const headers = new Headers({ location: `${originOf(req)}/lionel/login` });
  headers.append("set-cookie", `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
  return new Response(null, { status: 303, headers });
}
