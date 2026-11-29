import { PassThrough, Writable } from "node:stream";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  bucket: vi.fn(), createBucket: vi.fn(), request: vi.fn(), uploaded: Buffer.alloc(0), badRead: false, redirect: false,
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ storage: { getBucket: mock.bucket, createBucket: mock.createBucket } }) }));
vi.mock("node:https", () => ({ request: mock.request }));
import { backupCipher } from "../../src/lib/backup-crypto";
import { uploadSupabaseBackup } from "../../src/lib/supabase-backup";
let root: string;
beforeEach(() => {
  vi.resetAllMocks();
  mock.uploaded = Buffer.alloc(0); mock.badRead = false; mock.redirect = false;
  mock.bucket.mockResolvedValue({ data: { public: false } });
  vi.stubEnv("SECRET_STORE_DIRECTORY", "");
  vi.stubEnv("BACKUP_SUPABASE_URL", "https://synthetic.supabase.co");
  vi.stubEnv("BACKUP_SUPABASE_BUCKET", "mybot-backups");
  vi.stubEnv("BACKUP_SUPABASE_SERVICE_ROLE_KEY", "synthetic-backup-key-only");
  root = mkdtempSync(path.join(process.platform === "win32" ? tmpdir() : "/tmp/opencode", "mybot-backup-test-"));
  mock.request.mockImplementation((_url, options, callback) => {
    const chunks: Buffer[] = [];
    const req = new Writable({ write(chunk, _encoding, done) { chunks.push(Buffer.from(chunk)); done(); } });
    req.on("finish", () => queueMicrotask(() => {
      if (options.method === "POST") mock.uploaded = Buffer.concat(chunks);
      const body = options.method === "GET" ? Buffer.from(mock.uploaded) : Buffer.from("{}");
      if (options.method === "GET" && mock.badRead) body[body.length - 1] ^= 1;
      const response = new PassThrough() as PassThrough & { statusCode: number; headers: Record<string, string> };
      response.statusCode = mock.redirect ? 302 : 200;
      response.headers = { "content-length": String(body.length) };
      callback(response); response.end(body);
    }));
    return req;
  });
});
afterEach(() => { rmSync(root, { recursive: true, force: true }); vi.unstubAllEnvs(); });
function encryptedFile() {
  const { cipher, header } = backupCipher("synthetic-restore-key-only-123456789");
  const bytes = Buffer.concat([header, cipher.update("synthetic payload"), cipher.final(), cipher.getAuthTag()]);
  const file = path.join(root, "backup.enc");
  writeFileSync(file, bytes);
  return { file, bytes };
}
it("uploads only encrypted bytes to a private bucket and verifies an authenticated readback", async () => {
  const { file, bytes } = encryptedFile();
  const result = await uploadSupabaseBackup(file, "synthetic.json.gz");
  expect(result.verified).toBe(true);
  expect(mock.uploaded).toEqual(bytes);
  expect(mock.request).toHaveBeenCalledTimes(2);
  expect(String(mock.request.mock.calls[1][0])).toContain("/object/authenticated/mybot-backups/");
});
it("never uploads into an existing public bucket", async () => {
  mock.bucket.mockResolvedValue({ data: { public: true } });
  await expect(uploadSupabaseBackup(encryptedFile().file, "synthetic.enc")).rejects.toThrow(/private/);
  expect(mock.request).not.toHaveBeenCalled();
});
it("fails if remote bytes differ, even after a successful upload response", async () => {
  mock.badRead = true;
  await expect(uploadSupabaseBackup(encryptedFile().file, "synthetic.enc")).rejects.toThrow(/checksum/);
});
it("does not follow a redirect containing service credentials", async () => {
  mock.redirect = true;
  await expect(uploadSupabaseBackup(encryptedFile().file, "synthetic.enc")).rejects.toThrow(/rejected/);
  expect(mock.request).toHaveBeenCalledTimes(1);
});
it("rejects plaintext and traversal-like object names before any network work", async () => {
  const file = path.join(root, "plain.txt"); writeFileSync(file, "not-encrypted".repeat(10));
  await expect(uploadSupabaseBackup(file, "synthetic.enc")).rejects.toThrow(/encrypted/);
  await expect(uploadSupabaseBackup(file, "../private.enc")).rejects.toThrow(/object name/);
  expect(mock.bucket).not.toHaveBeenCalled();
  expect(mock.request).not.toHaveBeenCalled();
});
