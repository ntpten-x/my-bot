import { createHash } from "node:crypto";
import { isIP } from "node:net";

/**
 * Return the client address only when the deployment explicitly trusts the
 * reverse-proxy hop that supplied it. The raw socket address is unavailable in
 * a portable Next.js Request, so unconfigured deployments deliberately share a
 * single identity instead of trusting a spoofable forwarding header.
 */
export function trustedClientAddress(request: Request): string | null {
  const hops = Number(process.env.TRUST_PROXY_HOPS || 0);
  const chain = (request.headers.get("x-forwarded-for") || "").split(",").map((value) => value.trim());
  const candidate = Number.isInteger(hops) && hops >= 1 && hops <= 3 ? chain.at(-hops) || "" : "";
  return isIP(candidate) ? candidate : null;
}

/** Stable, non-reversible identity used by auth rate limits and lockout keys. */
export function requestIdentity(request: Request) {
  return createHash("sha256").update(trustedClientAddress(request) ?? "untrusted-shared").digest("hex");
}
