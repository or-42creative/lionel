import { originOf, resourceMetadata } from "@/lib/lionel/oauth";

// התיאור של שרת ה-MCP של ליונל ושל מי שמנפיק לו אסימונים (RFC 9728)
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return Response.json(resourceMetadata(originOf(req)), { headers: { "access-control-allow-origin": "*" } });
}
