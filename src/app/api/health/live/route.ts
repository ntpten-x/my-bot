import { publicBuildHeaders } from "@/lib/build-info";
import { publicHealth } from "@/lib/version";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(publicHealth(), { headers: { "cache-control": "no-store", ...publicBuildHeaders() } });
}

export function HEAD() {
  return new Response(null, { status: 200, headers: { "cache-control": "no-store", ...publicBuildHeaders() } });
}
