import { afterEach, expect, it, vi } from "vitest";
import { mfaRequiredForSession, sessionIsActive, sessionIsRecent } from "../../src/lib/session-policy";
afterEach(() => vi.unstubAllEnvs());
it("enforces idle, absolute, credential-version and MFA boundaries", () => {
  const now = Date.now();
  const session = { expiresAt: new Date(now + 8 * 3600000), createdAt: new Date(now), lastSeenAt: new Date(now), authVersion: 1, mfaVerifiedAt: null };
  const owner = { authVersion: 1, mfaSecret: null };
  expect(sessionIsActive(session, owner, now)).toBe(true);
  expect(sessionIsActive({ ...session, lastSeenAt: new Date(now - 30 * 60000) }, owner, now)).toBe(false);
  expect(sessionIsActive({ ...session, createdAt: new Date(now - 8 * 3600000) }, owner, now)).toBe(false);
  expect(sessionIsActive(session, { ...owner, authVersion: 2 }, now)).toBe(false);
  expect(sessionIsActive(session, { ...owner, mfaSecret: "encrypted" }, now)).toBe(false);
  expect(sessionIsRecent({ authenticatedAt: new Date(now - 5 * 60000) }, now)).toBe(false);
});
it("exempts verified Google sessions only from local MFA, never expiry or version fencing", () => {
  vi.stubEnv("SECURITY_RELEASE_READY", "1");
  vi.stubEnv("SECURITY_REQUIRE_MFA", "1");
  expect(mfaRequiredForSession({ authenticationMethod: "google" })).toBe(false);
  expect(mfaRequiredForSession({ authenticationMethod: "password" })).toBe(true);
  expect(mfaRequiredForSession({})).toBe(true);
  const now = Date.now();
  const session = { expiresAt: new Date(now + 60000), createdAt: new Date(now), lastSeenAt: new Date(now), authVersion: 1, mfaVerifiedAt: null };
  const owner = { authVersion: 1, mfaSecret: "synthetic-encrypted-secret" };
  expect(sessionIsActive(session, owner, now, true)).toBe(true);
  expect(sessionIsActive(session, owner, now)).toBe(false);
  expect(sessionIsActive(session, { ...owner, authVersion: 2 }, now, true)).toBe(false);
  expect(sessionIsActive({ ...session, expiresAt: new Date(now) }, owner, now, true)).toBe(false);
});
