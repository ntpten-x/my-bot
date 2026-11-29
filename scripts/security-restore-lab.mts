import "../src/lib/load-env";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import path from "node:path";

let directory: string | undefined, bin = "", startupAttempted = false, stopped = false;
try {
  const file = process.argv.slice(2).find(arg => !arg.startsWith("--"));
  if (!file || process.platform !== "linux" || (typeof process.getuid === "function" && process.getuid() === 0)) {
    throw new Error("Run with a backup file as an unprivileged Linux/WSL owner");
  }
  bin = ["/usr/lib/postgresql/18/bin", "/usr/lib/postgresql/17/bin"].find(dir => existsSync(path.join(dir, "initdb"))) || "";
  if (!bin) throw new Error("PostgreSQL server tools required in WSL/Linux");
  await mkdir("/tmp/opencode", { recursive: true });
  directory = await mkdtemp("/tmp/opencode/mybot-security-pg-");
  const data = path.join(directory, "db");
  execFileSync(path.join(bin, "initdb"), ["-D", data, "-A", "trust", "-U", "mybot_lab", "--no-locale", "-E", "UTF8"], { stdio: "pipe" });
  startupAttempted = true;
  execFileSync(path.join(bin, "pg_ctl"), ["-D", data, "-l", path.join(directory, "server.log"),
    "-o", `-k ${directory} -p 55441 -c listen_addresses='' -c unix_socket_permissions=0700`, "-w", "start"], { stdio: "pipe" });
  execFileSync(path.join(bin, "createdb"), ["-h", directory, "-p", "55441", "-U", "mybot_lab", "mybot_lab"], { stdio: "pipe" });
  const url = new URL("postgresql://mybot_lab@localhost:55441/mybot_lab");
  url.searchParams.set("host", directory);
  const output = execFileSync(process.execPath, ["--import", "tsx", "scripts/restore-drill.ts", path.resolve(file), "--lab"], {
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, TEST_DATABASE_URL: url.toString(), DATABASE_URL: url.toString(), DIRECT_URL: url.toString() },
  });
  if (!output.includes('"restored":true') || !output.includes('"sessionsRevoked":true') ||
    !output.includes('"automationDisabled":true') || !output.includes('"identityCredentialsPurged":true')) throw new Error("Restore verification incomplete");
  console.log("PASS encrypted restore into owned Unix-socket PostgreSQL lab; sessions revoked, automation disabled; no production restore");
} catch {
  console.error("FAIL restore lab; original database was not targeted; contents/credentials withheld");
  process.exitCode = 1;
} finally {
  if (startupAttempted && directory) {
    try { execFileSync(path.join(bin, "pg_ctl"), ["-D", path.join(directory, "db"), "-m", "fast", "-w", "stop"], { stdio: "pipe" }); stopped = true; }
    catch { console.error(`Owned lab could not be confirmed stopped; retained for owner review: ${directory}`); process.exitCode = 1; }
  }
  if (directory && (!startupAttempted || stopped)) await rm(directory, { recursive: true, force: true });
}
