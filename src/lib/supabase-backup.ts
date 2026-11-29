import { createClient } from "@supabase/supabase-js";
import { createReadStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { request } from "node:https";
import { createHash } from "node:crypto";
import { BACKUP_MAGIC } from "./backup-crypto";
import { serverSecret } from "./server-secret";

export const MAX_REMOTE_BACKUP_BYTES = 256 * 1024 * 1024;
export function supabaseBackupConfig() {
  const url = new URL(process.env.BACKUP_SUPABASE_URL || "");
  const bucket = process.env.BACKUP_SUPABASE_BUCKET || "mybot-backups";
  const key = serverSecret("BACKUP_SUPABASE_SERVICE_ROLE_KEY");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/"
    || !/^[a-z0-9-]+\.supabase\.co$/i.test(url.hostname) || url.port
    || !/^[a-z0-9][a-z0-9-]{2,62}$/.test(bucket) || !key) throw new Error("Private hosted Supabase backup configuration required");
  return { origin: url.origin, bucket, key };
}
export async function ensurePrivateBackupBucket(config = supabaseBackupConfig(), createIfMissing = true) {
  const client = createClient(config.origin, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, redirect: "error",
      signal: AbortSignal.any([...(init?.signal ? [init.signal] : []), AbortSignal.timeout(15000)]) }) },
  });
  const result = await client.storage.getBucket(config.bucket);
  if (result.data) {
    if (result.data.public !== false) throw new Error("Backup bucket must be private; refusing upload");
    return;
  }
  if (!createIfMissing || String(result.error?.statusCode) !== "404") throw new Error("Could not verify private backup bucket");
  const created = await client.storage.createBucket(config.bucket, {
    public: false, allowedMimeTypes: ["application/octet-stream"],
  });
  if (created.error) throw new Error("Could not create private backup bucket");
  // Recheck rather than assuming another concurrent creator used private defaults.
  const verified = await client.storage.getBucket(config.bucket);
  if (verified.error || !verified.data || verified.data.public !== false) throw new Error("Could not verify private backup bucket");
}
export async function uploadSupabaseBackup(file: string, name: string) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,180}$/.test(name)) throw new Error("Invalid backup object name");
  const size = (await stat(file)).size;
  if (size < BACKUP_MAGIC.length + 28 || size > MAX_REMOTE_BACKUP_BYTES) throw new Error("Backup size outside allowed bounds");
  const handle = await open(file, "r");
  try {
    const marker = Buffer.alloc(BACKUP_MAGIC.length);
    await handle.read(marker, 0, marker.length, 0);
    if (!marker.equals(BACKUP_MAGIC)) throw new Error("Remote backups must be encrypted");
  } finally { await handle.close(); }
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const sha256 = hash.digest("hex");
  const config = supabaseBackupConfig();
  await ensurePrivateBackupBucket(config);
  const objectKey = `${name}.${sha256}.enc`;
  const headers = { apikey: config.key, authorization: `Bearer ${config.key}` };
  await new Promise<void>((resolve, reject) => {
    const target = new URL(`/storage/v1/object/${config.bucket}/${encodeURIComponent(objectKey)}`, config.origin);
    const input = createReadStream(file);
    const req = request(target, { method: "POST", signal: AbortSignal.timeout(120000), headers: {
      ...headers, "content-type": "application/octet-stream", "content-length": size, "x-upsert": "true",
    } }, response => {
      response.resume();
      response.on("end", () => response.statusCode && response.statusCode >= 200 && response.statusCode < 300
        ? resolve() : reject(new Error("Private backup upload rejected")));
      response.on("error", reject); response.on("aborted", () => reject(new Error("Private backup upload interrupted")));
    });
    req.on("error", reject);
    input.on("error", () => { req.destroy(); reject(new Error("Could not read backup")); });
    req.on("close", () => input.destroy());
    input.pipe(req);
  });
  await verifySupabaseBackupObject({ objectKey, sha256, size }, config);
  return { objectKey, sha256, size, verified: true as const, provider: "supabase" as const };
}
export async function verifySupabaseBackupObject(meta: { objectKey: string; sha256: string; size: number }, config = supabaseBackupConfig()) {
  const { objectKey, sha256, size } = meta;
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,280}$/.test(objectKey) || !/^[a-f0-9]{64}$/.test(sha256) ||
    !objectKey.endsWith(`.${sha256}.enc`) || !Number.isInteger(size) || size < BACKUP_MAGIC.length + 28 || size > MAX_REMOTE_BACKUP_BYTES) {
    throw new Error("Invalid encrypted backup proof metadata");
  }
  const headers = { apikey: config.key, authorization: `Bearer ${config.key}` };
  // A 2xx upload is not proof of a usable remote copy: read encrypted bytes back,
  // bounded to the expected size, and compare their digest without buffering.
  await new Promise<void>((resolve, reject) => {
    const target = new URL(`/storage/v1/object/authenticated/${config.bucket}/${encodeURIComponent(objectKey)}`, config.origin);
    const req = request(target, { method: "GET", signal: AbortSignal.timeout(120000), headers }, response => {
      if (response.statusCode !== 200 || Number(response.headers["content-length"] || size) !== size) {
        response.destroy(); reject(new Error("Could not verify remote backup")); return;
      }
      const digest = createHash("sha256"); let received = 0;
      response.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received > size) { response.destroy(); reject(new Error("Remote backup size mismatch")); return; }
        digest.update(chunk);
      });
      response.on("end", () => received === size && digest.digest("hex") === sha256
        ? resolve() : reject(new Error("Remote backup checksum mismatch")));
      response.on("error", reject); response.on("aborted", () => reject(new Error("Remote backup verification interrupted")));
    });
    req.on("error", reject); req.end();
  });
}
