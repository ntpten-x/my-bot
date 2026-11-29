// Read-only release gate. Never print environment values or matching content.
import { readFileSync, readdirSync, existsSync, lstatSync } from "node:fs";
import path from "node:path";
import { parse } from "dotenv";

const env = { ...(existsSync(".env") ? parse(readFileSync(".env")) : {}), ...process.env };
const sensitive = /(?:SECRET|PASSWORD|PASS$|TOKEN$|PRIVATE_KEY|SERVICE_ROLE|DATABASE_URL|DIRECT_URL|API_KEY|WEBHOOK_URL|(?:ENCRYPTION|AUDIT|SIGNING)_KEY|_PREVIOUS_KEYS)/i;
const secrets = [];
const failures = [];
for (const [name, value] of Object.entries(env)) {
  if (name.startsWith("NEXT_PUBLIC_") || !sensitive.test(name) || typeof value !== "string") continue;
  if (value.length >= 16) secrets.push({ name, bytes: Buffer.from(value) });
  if (/(?:_PREVIOUS_KEYS|AI_KEY_SECRET_PREVIOUS)$/.test(name) && value) {
    try {
      const keys = JSON.parse(value);
      if (!Array.isArray(keys) || keys.some(key => typeof key !== "string" || key.length < 16)) throw new Error("Invalid keyring");
      for (const key of keys) secrets.push({ name, bytes: Buffer.from(key) });
    } catch { failures.push({ reason: "invalid_private_keyring", name }); }
  }
}
for (const name of Object.keys(env)) {
  if (name.startsWith("NEXT_PUBLIC_") && sensitive.test(name)) failures.push({ reason: "forbidden_public_environment", name });
}
let checked = 0;
function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink() || lstatSync(file).isSymbolicLink()) {
      failures.push({ reason: "public_symlink", file }); continue;
    }
    if (/^\.env(?:\.|$)|^\.git(?:$|\.)/i.test(entry.name) || /\.(?:env|map|pem|key|p12|pfx|sql|dump|sqlite|db)(?:$|\.)/i.test(entry.name)) {
      failures.push({ reason: "private_or_source_map_file", file }); continue;
    }
    if (entry.isDirectory()) { walk(file); continue; }
    if (!entry.isFile()) { failures.push({ reason: "invalid_public_file", file }); continue; }
    checked++;
    const content = readFileSync(file);
    for (const { name, bytes } of secrets) {
      if (content.includes(bytes)) failures.push({ reason: "server_secret_in_public_artifact", file, name });
    }
    if (/sourceMappingURL\s*=\s*data:application\/json/i.test(content.toString("utf8"))) {
      failures.push({ reason: "inline_browser_source_map", file });
    }
  }
}
try {
  if (!existsSync(".next/static")) throw new Error("Missing production build");
  walk(".next/static");
  if (existsSync("public")) walk("public");
  console.log(JSON.stringify({ ok: failures.length === 0, checkedFiles: checked, findings: failures }));
  if (failures.length) process.exitCode = 1;
} catch {
  console.error("FAIL public artifact inspection; build required or files unreadable; contents withheld");
  process.exitCode = 1;
}
