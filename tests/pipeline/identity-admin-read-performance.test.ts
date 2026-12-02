import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  transaction: vi.fn(),
  owners: vi.fn(), state: vi.fn(),
  users: vi.fn(), count: vi.fn(), roles: vi.fn(), statusCounts: vi.fn(),
}));
vi.mock("../../src/lib/prisma", () => ({ prisma: {
  $transaction: mock.transaction,
  owner: { findMany: mock.owners },
  identityState: { findUnique: mock.state },
  appUser: { findMany: mock.users, count: mock.count, groupBy: mock.statusCounts },
  accessRole: { findMany: mock.roles },
} }));
import { listIdentityAdmin } from "../../src/lib/identity/registry";

beforeEach(() => {
  vi.resetAllMocks();
  mock.owners.mockResolvedValue([{ id: "legacy-owner" }]);
  mock.state.mockResolvedValue({ id: "platform", ownerUserId: "owner-user", defaultRoleId: "builtin_member", revision: 1,
    owner: { legacyOwnerId: "legacy-owner", status: "active" } });
  mock.users.mockResolvedValue([]);
  mock.count.mockResolvedValue(0);
  mock.roles.mockResolvedValue([]);
  mock.statusCounts.mockResolvedValue([]);
});

it("loads the admin read view without the writer lock or an interactive transaction", async () => {
  const result = await listIdentityAdmin("legacy-owner");
  expect(result.summary.total).toBe(0);
  expect(mock.transaction).not.toHaveBeenCalled();
  expect(mock.owners).toHaveBeenCalledWith({ take: 2, select: { id: true } });
  expect(mock.state).toHaveBeenCalledWith({ where: { id: "platform" }, include: {
    owner: { select: { legacyOwnerId: true, status: true } },
  } });
  expect(mock.users).toHaveBeenCalledOnce();
  expect(mock.count).toHaveBeenCalledOnce();
  expect(mock.roles).toHaveBeenCalledOnce();
  expect(mock.statusCounts).toHaveBeenCalledOnce();
});

it("rejects a changed owner binding before reading accounts or roles", async () => {
  mock.state.mockResolvedValue({ id: "platform", ownerUserId: "owner-user", defaultRoleId: "builtin_member", revision: 1,
    owner: { legacyOwnerId: "another-owner", status: "active" } });
  await expect(listIdentityAdmin("legacy-owner")).rejects.toMatchObject({ code: "forbidden" });
  expect(mock.users).not.toHaveBeenCalled();
  expect(mock.roles).not.toHaveBeenCalled();
});

it("fails closed when the identity owner row is missing", async () => {
  mock.state.mockResolvedValue({ id: "platform", ownerUserId: "owner-user", defaultRoleId: "builtin_member", revision: 1, owner: null });
  await expect(listIdentityAdmin("legacy-owner")).rejects.toMatchObject({ code: "forbidden" });
  expect(mock.users).not.toHaveBeenCalled();
});
