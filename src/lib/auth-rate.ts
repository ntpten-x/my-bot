import { json } from "./http";
import { requestIdentity } from "./client-identity";
const buckets = new Map<string, { used: number; until: number }>();
export { requestIdentity };
function take(key: string, limit: number, now: number) {
  let bucket = buckets.get(key);
  if (!bucket || bucket.until <= now) { bucket = { used: 0, until: now + 60_000 }; buckets.delete(key); buckets.set(key, bucket); }
  bucket.used++;
  while (buckets.size > 4096) buckets.delete(buckets.keys().next().value!);
  return bucket.used <= limit;
}
/**
 * Run before database access. Limits are per client only; a global bucket here
 * would let one unknown caller deny authentication to the owner. A configured
 * edge/WAF must absorb distributed bursts, while the durable login guard and
 * bcrypt capacity bound the application itself.
 */
export function authRateError(request: Request, now = Date.now()) {
  if (take(`client:${requestIdentity(request)}`, 20, now)) return null;
  const response = json({ error: "เรียกยืนยันตัวตนบ่อยเกินไป กรุณารอสักครู่" }, 429);
  response.headers.set("Retry-After", "60"); return response;
}
