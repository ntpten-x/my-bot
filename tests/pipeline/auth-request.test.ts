import { afterEach, expect, it, vi } from "vitest";
import { authMutationError } from "../../src/lib/auth-request";
import { authOrigins } from "../../src/lib/auth-origins";
afterEach(() => vi.unstubAllEnvs());
const req = (headers: Record<string, string>) => new Request("https://mybot.example/api/auth/login", { method: "POST", headers });
it("rejects cross-site credentials and form posts before password verification", () => {
  vi.stubEnv("AUTH_URL", "");
  expect(authMutationError(req({ "content-type": "application/json", origin: "https://other.example" }))?.status).toBe(403);
  expect(authMutationError(req({ "content-type": "application/json", "sec-fetch-site": "cross-site" }))?.status).toBe(403);
  expect(authMutationError(req({ "content-type": "text/plain" }))?.status).toBe(415);
  expect(authMutationError(req({ "content-type": "application/json", origin: "https://mybot.example" }))).toBeNull();
  expect(authMutationError(req({ origin: "https://mybot.example" }), false)).toBeNull();
});
it("trusts local aliases only for a local installation, never an arbitrary public host", () => {
  vi.stubEnv("AUTH_URL", "http://localhost:8001");
  expect(authMutationError(new Request("http://127.0.0.1:8001/api/auth/login", { method: "POST", headers: { origin: "http://127.0.0.1:8001", "content-type": "application/json" } }))).toBeNull();
  vi.stubEnv("AUTH_URL", "https://mybot.example");
  expect(authOrigins()).toEqual(["https://mybot.example"]);
  expect(authMutationError(req({ origin: "http://localhost:8001", "content-type": "application/json" }))?.status).toBe(403);
  for (const value of ["http://public.example", "https://user:password@mybot.example", "https://mybot.example/path"]) {
    vi.stubEnv("AUTH_URL", value); expect(() => authOrigins()).toThrow();
  }
});
it("rejects public plaintext credential requests, including a spoofed local Host", () => {
  vi.stubEnv("AUTH_URL", "https://mybot.example");
  for (const headers of [
    { "content-type": "application/json" },
    { "content-type": "application/json", host: "localhost:8001" },
    { "content-type": "application/json", host: "192.168.1.40:8001" },
  ]) {
    expect(authMutationError(new Request("http://mybot.example/api/auth/login", { method: "POST", headers }))?.status).toBe(403);
  }
  expect(authMutationError(new Request("http://mybot.example/api/auth/login", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-proto": "https", origin: "https://mybot.example" },
  }))).toBeNull();
});
it("accepts JSON parameters but not a MIME type that merely starts with application/json", () => {
  vi.stubEnv("AUTH_URL", "https://mybot.example");
  expect(authMutationError(req({ "content-type": "application/json; charset=utf-8" }))).toBeNull();
  for (const type of ["application/jsonp", "application/json-evil", "application/json text/plain"]) {
    expect(authMutationError(req({ "content-type": type }))?.status).toBe(415);
  }
});
