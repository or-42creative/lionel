// אותו תיאור גם בכתובת עם נתיב המשאב (/.well-known/oauth-protected-resource/api/lionel/mcp)
import { originOf, resourceMetadata } from "@/lib/lionel/oauth";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json(resourceMetadata(originOf(req)), { headers: { "access-control-allow-origin": "*" } });
}
