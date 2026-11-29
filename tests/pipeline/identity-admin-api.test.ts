import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  getSession: vi.fn(), listIdentityAdmin: vi.fn(), saveRole: vi.fn(), deleteRole: vi.fn(), setDefaultRole: vi.fn(), updateUser: vi.fn(),
}));
vi.mock("../../src/lib/auth", () => ({ getSession: mock.getSession }));
vi.mock("../../src/lib/identity/registry", () => mock);
import { GET, POST } from "../../src/app/api/admin/identity/route";
const request = (body: unknown, origin = "http://localhost:8001") => new Request("http://localhost:8001/api/admin/identity", {
  method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH_URL", "http://localhost:8001");
  vi.stubEnv("SECURITY_RELEASE_READY", "0");
  mock.getSession.mockResolvedValue({ ownerId: "owner", authenticatedAt: new Date(), mfaEnabled: true });
  mock.listIdentityAdmin.mockResolvedValue({ users: [], roles: [] });
  mock.saveRole.mockResolvedValue({ id: "custom" });
});
afterEach(() => vi.unstubAllEnvs());
it("rejects member-only cookies before reading any administrative data", async () => {
  mock.getSession.mockResolvedValue(null);
  const response = await GET(new Request("http://localhost:8001/api/admin/identity", { headers: { cookie: "mybot_member_session=mbr_" + "a".repeat(43) } }));
  expect(response.status).toBe(401);
  expect(mock.listIdentityAdmin).not.toHaveBeenCalled();
});
it("passes user filters to the owner-scoped list and rejects invalid status values", async () => {
  const response = await GET(new Request("http://localhost:8001/api/admin/identity?q=tenx&page=2&roleId=builtin_viewer&status=active"));
  expect(response.status).toBe(200);
  expect(mock.listIdentityAdmin).toHaveBeenCalledWith("owner", "tenx", 2, { roleId: "builtin_viewer", status: "active" });
  mock.listIdentityAdmin.mockClear();
  expect((await GET(new Request("http://localhost:8001/api/admin/identity?status=owner"))).status).toBe(400);
  expect(mock.listIdentityAdmin).not.toHaveBeenCalled();
});
it("requires recent authentication for every administrative mutation", async () => {
  mock.getSession.mockResolvedValue({ ownerId: "owner", authenticatedAt: new Date(0), mfaEnabled: true });
  const response = await POST(request({ action: "save_role", name: "Reader", description: "", permissions: ["posts.read"] }));
  expect(response.status).toBe(403);
  expect((await response.json()).code).toBe("REAUTH_REQUIRED");
  expect(mock.saveRole).not.toHaveBeenCalled();
});
it("rejects cross-origin changes even for an authenticated owner", async () => {
  expect((await POST(request({ action: "delete_role", id: "role", revision: 1 }, "https://evil.invalid"))).status).toBe(403);
  expect(mock.deleteRole).not.toHaveBeenCalled();
});
it("does not accept owner/user impersonation fields in role updates", async () => {
  const response = await POST(request({ action: "save_role", name: "Reader", description: "", permissions: ["posts.read"], ownerUserId: "attacker" }));
  expect(response.status).toBe(400);
  expect(mock.saveRole).not.toHaveBeenCalled();
});
it("takes the actor from the server session and does not expose database errors", async () => {
  const body = { action: "save_role", name: "Reader", description: "", permissions: ["posts.read"] };
  expect((await POST(request(body))).status).toBe(200);
  expect(mock.saveRole).toHaveBeenCalledWith("owner", body);
  mock.saveRole.mockRejectedValue(new Error("synthetic-sensitive-database-detail"));
  const failed = await POST(request(body));
  expect(failed.status).toBe(500);
  expect(await failed.text()).not.toContain("synthetic-sensitive-database-detail");
});
