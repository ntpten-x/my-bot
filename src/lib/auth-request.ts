import { json } from "./http";
import { isHttpsRequest, isLocalNetworkHost, selfOriginOf } from "./request-security";
import { authOrigins } from "./auth-origins";

/** Reject browser cross-origin credential changes before reading or hashing a password. */
export function authMutationError(request: Request, requireJson = true) {
  const url = new URL(request.url);
  const local = isLocalNetworkHost(url.host) && isLocalNetworkHost(request.headers.get("host") || url.host);
  // Public credential mutations must arrive over TLS. Checking both the request
  // URL and Host prevents a local-looking Host from opening the plaintext path.
  // As elsewhere, forwarded protocol is trusted only behind a controlled proxy;
  // never expose the Node origin directly to the Internet.
  if (!local && !isHttpsRequest(request.headers, request.url)) {
    return json({ error: "การยืนยันตัวตนผ่านอินเทอร์เน็ตต้องใช้ HTTPS" }, 403);
  }
  const origin = request.headers.get("origin");
  const allowed = process.env.AUTH_URL
    ? authOrigins() : [selfOriginOf(request.headers, request.url)];
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && !allowed.includes(origin))) {
    return json({ error: "อนุญาตคำขอจากหน้า MY-BOT นี้เท่านั้น" }, 403);
  }
  if (requireJson && request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return json({ error: "ต้องส่งข้อมูล JSON" }, 415);
  }
  return null;
}
