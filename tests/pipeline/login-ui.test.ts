// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
// Next compiles the actual CSS; these DOM tests exercise behavior, not PostCSS.
vi.mock("../../src/app/login/login.module.css", () => ({ default: {} }));

beforeEach(() => {
  vi.stubGlobal("localStorage", window.localStorage);
});

afterEach(() => {
  window.localStorage.clear();
  document.documentElement.className = "dark";
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function renderLogin(
  onLogin?: (init?: RequestInit) => Response | Promise<Response>,
  status: Record<string, unknown> = {},
) {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes("/api/auth/status")) {
      return Response.json({ authenticated: false, needsSetup: false, ...status });
    }
    if (String(url).includes("/api/auth/login") && onLogin) {
      return onLogin(init);
    }
    if (String(url).includes("/api/v1/health")) {
      return Response.json({ ok: true, version: "test" });
    }
    return Response.json({});
  });
  vi.stubGlobal("fetch", fetchMock);

  const { default: LoginPage } = await import("../../src/app/login/page");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(LoginPage));
  });
  await act(async () => {
    await Promise.resolve();
  });
  return { container, root, fetchMock };
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}
it("Google-only mode removes the password form and reset link rather than merely hiding OTP", async () => {
  const { container, root } = await renderLogin(undefined, { passwordLoginEnabled: false });
  try {
    expect(container.querySelector("form")).toBeNull();
    expect(container.querySelector("#password")).toBeNull();
    expect(container.querySelector('a[href="/reset-password"]')).toBeNull();
    expect(container.textContent).toContain("เข้าสู่ระบบและสมัครบัญชีผ่าน Google เท่านั้น");
  } finally { await act(async () => root.unmount()); container.remove(); }
});

it("login page shows the enterprise card and accessible fields without local MFA controls", async () => {
  const { container, root } = await renderLogin();
  try {
    expect(container.textContent).toContain("MY-");
    expect(container.textContent).toContain("BOT");
    expect(container.textContent).toContain("ระบบจัดการบอท");
    expect(container.textContent).toContain("ชื่อผู้ใช้");
    expect(container.textContent).toContain("รหัสผ่าน");
    expect(container.textContent).toContain("จดจำการเข้าสู่ระบบ");
    expect(container.textContent).toContain("ระบบพร้อมใช้งาน");
    expect(container.textContent).not.toContain("Authenticator");
    expect(container.textContent).not.toContain("เว้นว่างได้ถ้ายังไม่เปิด MFA");
    expect(container.textContent).toMatch(/เข้าสู่ระบบ/);
    expect(container.textContent).toContain("ลืมรหัสผ่าน");
    expect(container.querySelector("[data-login-atmosphere]")).toBeTruthy();
    expect(container.querySelector('[data-login-card="enterprise-v2"]')).toBeTruthy();
    expect(container.querySelector('button[aria-label*="โหมด"], button[title*="โหมด"]')).toBeTruthy();
    expect(container.querySelector('button[aria-label="แสดงรหัสผ่าน"]')).toBeTruthy();
    expect(container.querySelector('a[href="/reset-password"]')).toBeTruthy();
    expect(container.querySelector("#username")).toBeTruthy();
    expect(container.querySelector("#password")).toBeTruthy();
    expect(container.querySelector("#otp")).toBeNull();
    expect((container.querySelector("#username") as HTMLInputElement).value).toBe("");
    expect(container.querySelector('label[for="username"]')).toBeTruthy();
    expect(container.querySelector('label[for="password"]')).toBeTruthy();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("renders the login form before the status check finishes", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
  const { default: LoginPage } = await import("../../src/app/login/page");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(React.createElement(LoginPage)));
    expect(container.querySelector("#username")).toBeTruthy();
    expect(container.querySelector("#password")).toBeTruthy();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("login page toggles password visibility without exposing local MFA", async () => {
  const { container, root } = await renderLogin();
  try {
    expect(container.querySelector("#otp")).toBeNull();
    expect(container.querySelector('[autocomplete="one-time-code"]')).toBeNull();

    const show = container.querySelector('button[aria-label="แสดงรหัสผ่าน"]') as HTMLButtonElement;
    expect(show).toBeTruthy();
    expect((container.querySelector("#password") as HTMLInputElement).type).toBe("password");
    await act(async () => {
      show.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect((container.querySelector("#password") as HTMLInputElement).type).toBe("text");
    expect(container.querySelector('button[aria-label="ซ่อนรหัสผ่าน"]')).toBeTruthy();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("submits username and password without an OTP field or code payload", async () => {
  const { container, root, fetchMock } = await renderLogin(() => Response.json({ ok: true }));
  try {
    expect(container.querySelector("#otp")).toBeNull();
    expect(container.querySelector('input[name="code"]')).toBeNull();

    const password = container.querySelector("#password") as HTMLInputElement;
    await act(async () => {
      setInputValue(container.querySelector("#username") as HTMLInputElement, "test-owner");
      setInputValue(password, "secret-pass");
    });

    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    const loginCall = fetchMock.mock.calls.find(([url]) => String(url).includes("/api/auth/login"));
    expect(loginCall).toBeTruthy();
    expect(JSON.parse(String(loginCall![1]?.body))).toEqual({
      username: "test-owner",
      password: "secret-pass",
    });
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("preserves required fields and existing username validation", async () => {
  const { container, root } = await renderLogin();
  try {
    const form = container.querySelector("form")!;
    const username = container.querySelector("#username") as HTMLInputElement;
    const password = container.querySelector("#password") as HTMLInputElement;
    expect(form.checkValidity()).toBe(false);
    expect(username.validity.valueMissing).toBe(true);
    expect(password.validity.valueMissing).toBe(true);
    await act(async () => {
      setInputValue(username, "invalid name");
      setInputValue(password, "synthetic-password");
    });
    expect(username.validity.patternMismatch).toBe(true);
    await act(async () => setInputValue(username, "test-owner"));
    expect(form.checkValidity()).toBe(true);
    expect(username.maxLength).toBe(64);
    expect(password.maxLength).toBe(200);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("shows loading and prevents duplicate requests even before React re-renders", async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>((done) => { resolve = done; });
  const { container, root, fetchMock } = await renderLogin(() => pending);
  try {
    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(fetchMock.mock.calls.filter(([url]) => url === "/api/auth/login")).toHaveLength(1);
    expect((container.querySelector('button[type="submit"]') as HTMLButtonElement).disabled).toBe(true);
    expect(form.getAttribute("aria-busy")).toBe("true");
    expect(container.textContent).toContain("กำลังเข้าสู่ระบบ…");
    await act(async () => resolve(Response.json({ ok: true })));
    expect(router.replace).toHaveBeenCalledWith("/feed");
    expect(router.refresh).toHaveBeenCalled();
    expect(form.getAttribute("aria-busy")).toBe("false");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it.each([
  { weakPassword: true },
  { mfaSetupRequired: true },
])("preserves the security redirect for %j", async (result) => {
  const { container, root } = await renderLogin(() => Response.json(result));
  try {
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(router.replace).toHaveBeenCalledWith("/settings/security");
    expect(router.refresh).toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("restores only the remembered username and never stores the password", async () => {
  localStorage.setItem("mybot.login.remember", "1");
  localStorage.setItem("mybot.login.username", "saved-owner");
  const { container, root } = await renderLogin(() => Response.json({ ok: true }));
  try {
    expect((container.querySelector("#username") as HTMLInputElement).value).toBe("saved-owner");
    expect((container.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
    expect((container.querySelector("#password") as HTMLInputElement).value).toBe("");
    await act(async () => {
      setInputValue(container.querySelector("#password") as HTMLInputElement, "synthetic-secret");
    });
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(JSON.stringify(localStorage)).not.toContain("synthetic-secret");
    await act(async () => (container.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    await act(async () => {
      container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(localStorage.getItem("mybot.login.username")).toBeNull();
    expect(localStorage.getItem("mybot.login.remember")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("switches light and dark themes using the existing theme preference", async () => {
  const { container, root } = await renderLogin();
  try {
    await act(async () => (container.querySelector('button[aria-label="สลับเป็นโหมดสว่าง"]') as HTMLButtonElement).click());
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(localStorage.getItem("theme")).toBe("light");
    await act(async () => (container.querySelector('button[aria-label="สลับเป็นโหมดมืด"]') as HTMLButtonElement).click());
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("theme")).toBe("dark");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("shows login error with role=alert when login API fails", async () => {
  const { container, root } = await renderLogin(() =>
    Response.json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 }),
  );
  try {
    const password = container.querySelector("#password") as HTMLInputElement;
    await act(async () => {
      setInputValue(password, "wrong-pass");
    });

    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    const alert = container.querySelector('[role="alert"]');
    expect(alert).toBeTruthy();
    expect(alert?.textContent).toBe("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
    expect(container.querySelector("#otp")).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("directs legacy MFA-protected password accounts to Google without restoring an OTP field", async () => {
  const { container, root } = await renderLogin(() =>
    Response.json({ error: "กรอกรหัส Authenticator หรือ recovery code", mfaRequired: true }, { status: 401 }),
  );
  try {
    expect(container.querySelector("#otp")).toBeNull();
    const password = container.querySelector("#password") as HTMLInputElement;
    await act(async () => {
      setInputValue(password, "correct-pass");
    });

    const form = container.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe("กรุณาเข้าสู่ระบบด้วยปุ่ม Google ด้านบน");
    expect(container.querySelector("#otp")).toBeNull();
    expect(container.textContent).not.toContain("Authenticator");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
