import "../src/lib/load-env";
import { mkdir, lstat, writeFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import path from "node:path";
import { homedir } from "node:os";
import { serverSecret } from "../src/lib/server-secret";
import { dotenvOverlay, prepareSecurityStage } from "../src/lib/security/stage";

try {
  if (!process.argv.includes("--write")) {
    console.log("PLAN ONLY: --write creates private staged runtime credentials. Does not change .env, database roles, Render or Google.");
  } else {
    const env = { ...process.env };
    for (const name of ["AI_KEY_SECRET", "SECURITY_AUDIT_KEY", "SECURITY_AUDIT_PREVIOUS_KEYS",
      "BACKUP_ENCRYPTION_KEY", "BACKUP_ENCRYPTION_PREVIOUS_KEYS", "BOOTSTRAP_TOKEN", "BACKUP_SUPABASE_SERVICE_ROLE_KEY"] as const) {
      env[name] = serverSecret(name);
    }
    const loginIndex = process.argv.indexOf("--login");
    const login = loginIndex < 0 ? "mybot_app" : process.argv[loginIndex + 1];
    if (!login || !/^mybot_app(?:_[a-z0-9_]{1,45})?$/.test(login)) throw new Error("Use a dedicated mybot_app login name");
    const stage = prepareSecurityStage(env, login);
    const base = path.join(homedir(), ".mybot-security");
    await mkdir(base, { recursive: true, mode: 0o700 });
    const stat = await lstat(base);
    if (!stat.isDirectory() || (process.platform !== "win32" &&
      ((stat.mode & 0o077) || (typeof process.getuid === "function" && stat.uid !== process.getuid())))) throw new Error("Private security staging directory required");
    const directory = path.join(base, randomUUID());
    await mkdir(directory, { mode: 0o700 });
    const body = JSON.stringify(stage, null, 2);
    await writeFile(path.join(directory, "stage.json"), body, { mode: 0o600, flag: "wx" });
    await writeFile(path.join(directory, "runtime.env"), dotenvOverlay(stage.overlay), { mode: 0o600, flag: "wx" });
    await writeFile(path.join(directory, "complete.json"), JSON.stringify({
      format: stage.format, sha256: createHash("sha256").update(body).digest("hex"),
    }), { mode: 0o600, flag: "wx" });
    console.log(JSON.stringify({ ok: true, directory, activated: false, secretsDisplayed: false }));
    console.log("Keep this directory private/offline. Fill the NEW Google secret through the existing masked helper, and the backup key in runtime.env. Follow docs/SECURITY-ROLLOUT.th.md before applying.");
  }
} catch { console.error("FAIL security staging; existing .env and credentials unchanged; details withheld"); process.exitCode = 1; }
