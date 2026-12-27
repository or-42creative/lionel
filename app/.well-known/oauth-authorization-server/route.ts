import { authServerMetadata, originOf } from "@/lib/lionel/oauth";

// התיאור של שרת ההרשאות של ליונל, בשביל Claude (RFC 8414)
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json(authServerMetadata(originOf(req)), { headers: { "access-control-allow-origin": "*" } });
}
