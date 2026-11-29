// Synthetic, local-only acceptance: no real login, OAuth exchange or external fetch.
import assert from "node:assert/strict";
const origin = new URL(process.env.MYBOT_SECURITY_TEST_ORIGIN || "http://127.0.0.1:8001");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname), "Loopback server required");
assert.ok(!origin.username && !origin.password && !origin.search && !origin.hash && origin.pathname === "/");
const base = origin.origin;
async function request(path, init = {}) {
  return fetch(base + path, { ...init, redirect: "manual", signal: AbortSignal.timeout(10000) });
}
const health = await request("/api/v1/health");
assert.equal(health.status, 200, "Local health");
assert.deepEqual(Object.keys(await health.json()).sort(), ["ok", "version"], "Public health has no diagnostic credentials");
const login = await request("/login");
assert.equal(login.status, 200);
assert.equal(login.headers.get("x-powered-by"), null);
const csp = login.headers.get("content-security-policy") || "";
assert.ok(csp.includes("'nonce-") && csp.includes("frame-ancestors 'none'"));
assert.ok(!csp.includes("'unsafe-eval'"));
assert.match(login.headers.get("cache-control") || "", /no-store/);

for (const cookie of ["", `mybot_session=${"a".repeat(64)}`, `mybot_session=mbr_${"a".repeat(43)}`]) {
  for (const path of ["/api/posts", "/api/settings", "/api/admin/identity", "/api/system/overview"]) {
    const response = await request(path, { headers: cookie ? { cookie } : {} });
    assert.equal(response.status, 401, `Anonymous/forged credential denied: ${path}`);
    assert.match(response.headers.get("cache-control") || "", /no-store/);
  }
}
const csrf = await request("/api/auth/login", {
  method: "POST", headers: { origin: "https://attacker.example.invalid", "sec-fetch-site": "cross-site", "content-type": "application/json" },
  body: "{}",
});
assert.equal(csrf.status, 403, "Cross-site credential mutation denied before password verification");
const cors = await request("/api/settings", {
  method: "OPTIONS", headers: { origin: "https://attacker.example.invalid", "access-control-request-method": "PUT" },
});
assert.equal(cors.headers.get("access-control-allow-origin"), null);
for (const path of ["/.env", "/.git/config", "/data/backups"]) {
  const response = await request(path);
  assert.ok(response.status === 404 || ([303, 307, 308].includes(response.status) &&
    new URL(response.headers.get("location"), base).pathname === "/login"), `Private path not served anonymously: ${path}`);
}
console.log("PASS local production security: CSP/no fingerprint, no-cache, anonymous/forged credential denial, CSRF, CORS and private paths; no real login or external acceptance");
