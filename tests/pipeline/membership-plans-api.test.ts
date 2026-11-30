import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  authed: vi.fn(), mutation: vi.fn(), getCatalog: vi.fn(), saveCatalog: vi.fn(),
}));
vi.mock("../../src/lib/guard", () => ({ authed: mock.authed }));
vi.mock("../../src/lib/auth-request", () => ({ authMutationError: mock.mutation }));
vi.mock("../../src/lib/membership/catalog-store", () => ({ getPlanCatalog: mock.getCatalog, savePlanCatalog: mock.saveCatalog }));

import { GET, PUT } from "../../src/app/api/admin/plans/route";
import { DEFAULT_CATALOG } from "../../src/lib/membership/catalog";

const request = (body: unknown) => new Request("http://localhost:8001/api/admin/plans", {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  mock.authed.mockResolvedValue({ session: { ownerId: "owner" }, error: null });
  mock.mutation.mockReturnValue(null);
  mock.getCatalog.mockResolvedValue(DEFAULT_CATALOG);
  mock.saveCatalog.mockResolvedValue({ ...DEFAULT_CATALOG, revision: 2 });
});

it("requires owner authentication to view draft pricing", async () => {
  mock.authed.mockResolvedValue({ session: null, error: Response.json({ error: "login" }, { status: 401 }) });
  expect((await GET()).status).toBe(401);
  expect(mock.getCatalog).not.toHaveBeenCalled();
});

it("requires a recent authenticated session and mutation protection to save", async () => {
  mock.mutation.mockReturnValueOnce(Response.json({ error: "origin" }, { status: 403 }));
  expect((await PUT(request(DEFAULT_CATALOG))).status).toBe(403);
  mock.authed.mockResolvedValueOnce({ session: null, error: Response.json({ error: "recent" }, { status: 403 }) });
  expect((await PUT(request(DEFAULT_CATALOG))).status).toBe(403);
  expect(mock.authed).toHaveBeenCalledWith({ recent: true });
  expect(mock.saveCatalog).not.toHaveBeenCalled();
});

it("rejects client supplied extra fields and saves only validated catalog data", async () => {
  expect((await PUT(request({ ...DEFAULT_CATALOG, checkoutEnabled: true }))).status).toBe(400);
  expect(mock.saveCatalog).not.toHaveBeenCalled();
  const response = await PUT(request(DEFAULT_CATALOG));
  expect(response.status).toBe(200);
  expect(mock.saveCatalog).toHaveBeenCalledWith("owner", DEFAULT_CATALOG);
});
