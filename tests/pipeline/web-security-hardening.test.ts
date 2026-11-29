import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import config from "../../next.config";
import { EXTENSION_PUBLIC_FILES, extensionFiles } from "../../src/lib/extension-package";
import { securityHeaders } from "../../src/lib/security-headers";

it("does not publish browser source maps or the framework fingerprint", () => {
  const production = config("phase-production-build");
  expect(production.poweredByHeader).toBe(false);
  expect(production.productionBrowserSourceMaps).toBe(false);
  const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;
  expect(scripts.build).toMatch(/next build\s*&&\s*npm run security:artifacts/);
});
it("keeps every shipped extension runtime module and excludes undeclared files", () => {
  const files = extensionFiles().map(file => file.name.replace("mybot-extension/", ""));
  expect(new Set(files)).toEqual(new Set(EXTENSION_PUBLIC_FILES));
  const manifest = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
  for (const file of [
    manifest.background.service_worker, manifest.action.default_popup,
    ...manifest.content_scripts.flatMap((script: { js: string[] }) => script.js),
  ]) expect(files).toContain(file);
});
it("keeps production CSP nonce-bound without eval, unsafe inline scripts, framing or referrer leakage", () => {
  const headers = securityHeaders(true, "synthetic-nonce");
  const policy = headers["Content-Security-Policy"];
  expect(policy).toContain("'nonce-synthetic-nonce'");
  expect(policy.split(";").find(part => part.trim().startsWith("script-src"))).not.toMatch(/unsafe-(?:eval|inline)/);
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("object-src 'none'");
  expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  expect(headers["Referrer-Policy"]).toBe("no-referrer");
});
