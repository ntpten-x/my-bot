import { expect, it } from "vitest";
import { cpSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { extensionFiles, extensionZip } from "../../src/lib/extension-package";

it("packages only public origin configuration and explicitly scoped install permissions", () => {
  const files = extensionFiles(undefined, "https://custom.example");
  const config = JSON.parse(files.find(file => file.name.endsWith("/install-config.json"))!.data.toString());
  expect(config).toEqual({ apiBase: "https://custom.example" });
  const manifest = JSON.parse(files.find(file => file.name.endsWith("/manifest.json"))!.data.toString());
  expect(manifest.host_permissions).toContain("https://custom.example/*");
  expect(manifest.content_scripts.find((script: {js:string[]})=>script.js.includes("bridge.js"))).toMatchObject({ matches: expect.arrayContaining(["https://custom.example/*"]), js: expect.arrayContaining(["connect-page.js"]) });
  expect(files.some(file=>file.name.endsWith("/connect.js"))).toBe(true);
  expect(manifest.permissions).not.toContain("cookies");
  expect(manifest).not.toHaveProperty("externally_connectable");
});
it("rejects credential-bearing URLs and remote plaintext origins", () => {
  for (const origin of ["http://remote.example", "https://owner:password@custom.example", "https://custom.example/path", "https://custom.example?token=bad"]) expect(()=>extensionFiles(undefined,origin)).toThrow();
  expect(()=>extensionFiles(undefined,"http://localhost:8001")).not.toThrow();
  expect(()=>extensionFiles(undefined,"http://192.168.1.40:8001")).not.toThrow();
});
it("does not serve a cached bundle configured for another origin", () => {
  const one = extensionZip("https://one.example"), two = extensionZip("https://two.example");
  expect(one.equals(two)).toBe(false);
  expect(extensionZip("https://one.example").equals(one)).toBe(true);
});
it("never bundles extra credentials, backups or undeclared scripts from the extension directory", () => {
  const root = mkdtempSync(path.join(process.platform === "win32" ? tmpdir() : "/tmp/opencode", "mybot-public-package-"));
  try {
    cpSync("extension", root, { recursive: true });
    for (const name of [".env", "credentials.json", "backup.json", "unexpected.js", "background.js.map"]) {
      writeFileSync(path.join(root, name), "SYNTHETIC_PRIVATE_MARKER");
    }
    const files = extensionFiles(root, "https://custom.example");
    expect(files.some(file => file.data.includes(Buffer.from("SYNTHETIC_PRIVATE_MARKER")))).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
it.skipIf(process.platform === "win32")("refuses a symlink in an otherwise allowlisted runtime filename", () => {
  const root = mkdtempSync("/tmp/opencode/mybot-public-package-");
  try {
    cpSync("extension", root, { recursive: true });
    writeFileSync(path.join(root, "private.txt"), "SYNTHETIC_PRIVATE_MARKER");
    unlinkSync(path.join(root, "background.js"));
    symlinkSync(path.join(root, "private.txt"), path.join(root, "background.js"));
    expect(() => extensionFiles(root)).toThrow();
  } finally { rmSync(root, { recursive: true, force: true }); }
});
