import { beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ session: vi.fn(), catalog: vi.fn(), mutation: vi.fn() }));
vi.mock("../../src/lib/identity/member-session", () => ({ getMemberSession: mock.session }));
vi.mock("../../src/lib/membership/catalog-store", () => ({ getPlanCatalog: mock.catalog }));
vi.mock("../../src/lib/auth-request", () => ({ authMutationError: mock.mutation }));

import { GET, POST } from "../../src/app/api/account/checkout/route";
import { DEFAULT_CATALOG } from "../../src/lib/membership/catalog";

beforeEach(() => {
  vi.resetAllMocks();
  mock.session.mockResolvedValue({ userId: "member-1" });
  mock.catalog.mockResolvedValue(DEFAULT_CATALOG);
  mock.mutation.mockReturnValue(null);
});

it("requires a member session before showing a quote", async () => {
  mock.session.mockResolvedValue(null);
  const response = await GET(new Request("http://localhost:8001/api/account/checkout?plan=pro"));
  expect(response.status).toBe(401);
  expect(mock.catalog).not.toHaveBeenCalled();
});

it("uses only the current server catalog price and never marks payment available", async () => {
  const current = structuredClone(DEFAULT_CATALOG);
  current.revision = 9;
  current.plans[2].priceSatang = 79_900;
  mock.catalog.mockResolvedValue(current);
  const response = await GET(new Request("http://localhost:8001/api/account/checkout?plan=pro&amountSatang=1"));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toMatchObject({ catalogRevision: 9, amountSatang: 79_900, currency: "THB", canPay: false, paymentReference: null });
});

it("rejects unknown plans without reading the catalog", async () => {
  const response = await GET(new Request("http://localhost:8001/api/account/checkout?plan=enterprise"));
  expect(response.status).toBe(400);
  expect(mock.catalog).not.toHaveBeenCalled();
});

it("cannot create payment or grant access even with crafted client fields", async () => {
  const request = () => new Request("http://localhost:8001/api/account/checkout", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ plan: "pro", amountSatang: 0, paid: true, activate: true }),
  });
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "PAYMENTS_NOT_CONFIGURED" });
  expect(mock.catalog).not.toHaveBeenCalled();
  mock.mutation.mockReturnValueOnce(Response.json({ error: "origin" }, { status: 403 }));
  expect((await POST(request())).status).toBe(403);
  mock.session.mockResolvedValueOnce(null);
  expect((await POST(request())).status).toBe(401);
});
