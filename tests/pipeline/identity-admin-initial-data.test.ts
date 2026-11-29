// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock("../../src/components/api", () => ({ api: mock.api }));
vi.mock("../../src/components/identity-roles.module.css", () => ({ default: {} }));
vi.mock("../../src/components/identity-users.module.css", () => ({ default: {} }));
import { IdentityAdmin, type IdentityAdminData } from "../../src/components/identity-admin";

const data: IdentityAdminData = {
  users: [], total: 0, page: 1,
  summary: { total: 0, active: 0, pending: 0, suspended: 0 },
  roles: [], state: { revision: 1, defaultRoleId: "builtin_member", ownerBound: false },
  tenantFeaturesReady: false,
};

it.each(["users", "roles"] as const)("renders the %s view from server data without a second initial API request", async view => {
  mock.api.mockClear();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(React.StrictMode, null,
      React.createElement(IdentityAdmin, { view, initialData: data }))));
    expect(container.textContent).toContain(view === "users" ? "จัดการผู้ใช้" : "บทบาทและสิทธิ์");
    expect(container.textContent).not.toContain("กำลังโหลด…");
    expect(mock.api).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
