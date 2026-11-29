// Passive inspection only. No credentials, login attempts, payloads or WAF bypass.
import assert from "node:assert/strict";
const index = process.argv.indexOf("--origin");
assert.ok(index >= 0 && process.argv[index + 1], "Supply --origin https://your-owned-public-host");
const origin = new URL(process.argv[index + 1]);
assert.ok(origin.protocol === "https:" && !origin.username && !origin.password && !origin.search && !origin.hash && origin.pathname === "/");
assert.ok(!["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname));
const checks = [];
try {
  const response = await fetch(new URL("/login", origin), { redirect: "manual", signal: AbortSignal.timeout(60000) });
  const policy = response.headers.get("content-security-policy") || "";
  checks.push({ check: "https_login", pass: response.status === 200 });
  checks.push({ check: "nonce_csp", pass: policy.includes("'nonce-") && policy.includes("frame-ancestors 'none'") && !policy.includes("'unsafe-eval'") });
  checks.push({ check: "no_framework_fingerprint", pass: !response.headers.has("x-powered-by") });
  checks.push({ check: "private_no_cache", pass: /no-store/.test(response.headers.get("cache-control") || "") });
  checks.push({ check: "hsts", pass: Number(/max-age=(\d+)/i.exec(response.headers.get("strict-transport-security") || "")?.[1] || 0) >= 15552000 });
  const plain = new URL("/login", origin); plain.protocol = "http:";
  const redirected = await fetch(plain, { redirect: "manual", signal: AbortSignal.timeout(15000) });
  const target = new URL(redirected.headers.get("location") || "/", plain);
  checks.push({ check: "http_redirects_to_same_https_host", pass: [301, 302, 307, 308].includes(redirected.status) && target.origin === origin.origin });
  const health = await fetch(new URL("/api/v1/health", origin), { redirect: "error", signal: AbortSignal.timeout(15000) });
  const body = await health.json();
  checks.push({ check: "minimal_public_health", pass: health.ok && body.ok === true && Object.keys(body).sort().join(",") === "ok,version" });
  if (process.argv.includes("--require-google-only")) {
    const status = await fetch(new URL("/api/auth/status", origin), { redirect: "error", signal: AbortSignal.timeout(15000) });
    const auth = await status.json();
    const google = await fetch(new URL("/api/auth/google/status", origin), { redirect: "error", signal: AbortSignal.timeout(15000) });
    checks.push({ check: "password_surface_closed", pass: status.ok && auth.passwordLoginEnabled === false });
    checks.push({ check: "owner_setup_complete", pass: status.ok && auth.needsSetup === false });
    checks.push({ check: "google_config_and_schema_ready", pass: google.ok && (await google.json()).enabled === true });
  }
  console.log(JSON.stringify({ origin: origin.origin, checks, wafRules: "not verified by passive HTTP", originFirewall: "not verified", proxyHeaderTrust: "requires hosting console review" }));
  if (checks.some(check => !check.pass)) process.exitCode = 1;
} catch {
  console.error("FAIL passive hosting inspection; review availability/TLS/origin; response contents withheld");
  process.exitCode = 1;
}
