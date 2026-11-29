import { googleConfig } from "@/lib/identity/config";
import { json } from "@/lib/http";
import { identitySchemaReady } from "@/lib/identity/readiness";

export const dynamic = "force-dynamic";
export async function GET() {
  try { return json({ enabled: Boolean(googleConfig()) && await identitySchemaReady() }); }
  catch { return json({ enabled: false }); }
}
