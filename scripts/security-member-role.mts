import "../src/lib/load-env";
import { randomBytes } from "node:crypto";
import { constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, writeFileSync, closeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { provisionMemberRuntimeRole } from "../src/lib/security/member-runtime-role";
import { runtimeDatabaseUrl } from "../src/lib/security/runtime-role";

const root = path.join(os.homedir(), ".mybot-security");
const at = process.argv.indexOf("--stage");
const directory = at >= 0 && process.argv[at + 1] ? path.resolve(process.argv[at + 1]) : "";
const prepare = process.argv.includes("--prepare");
const apply = process.argv.includes("--apply");
let db: PrismaClient | undefined;

function privateDirectory(target: string) {
  const stat = lstatSync(target);
  if (!stat.isDirectory() || (process.platform !== "win32" &&
    ((stat.mode & 0o077) || (typeof process.getuid === "function" && stat.uid !== process.getuid())))) {
    throw new Error("Stage directory must be private and owned by this operator");
  }
}
function stageFile(target: string) {
  if (!lstatSync(target).isFile()) throw new Error("Stage must be a regular file");
  const fd = openSync(target, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > 4096 || (process.platform !== "win32" &&
      ((stat.mode & 0o077) || (typeof process.getuid === "function" && stat.uid !== process.getuid())))) {
      throw new Error("Stage file must be private and owned by this operator");
    }
    return readFileSync(fd, "utf8");
  } finally { closeSync(fd); }
}

try {
  if (!directory || path.dirname(directory) !== root || prepare === apply) {
    throw new Error("Use --stage ~/.mybot-security/<new-directory> with exactly one of --prepare or --apply");
  }
  if (prepare) {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    privateDirectory(root);
    mkdirSync(directory, { mode: 0o700 });
    const stage = { format: "mybot-member-role-stage-v1", login: "mybot_member",
      password: randomBytes(48).toString("base64url") };
    writeFileSync(path.join(directory, "member-role.json"), JSON.stringify(stage), { mode: 0o600, flag: "wx" });
    console.log(JSON.stringify({ ok: true, mode: "prepared", stage: directory, credentialsPrinted: false }));
  } else {
    privateDirectory(root);
    privateDirectory(directory);
    const stage = JSON.parse(stageFile(path.join(directory, "member-role.json"))) as Record<string, unknown>;
    if (stage.format !== "mybot-member-role-stage-v1" || stage.login !== "mybot_member"
      || typeof stage.password !== "string" || !/^[A-Za-z0-9_-]{43,128}$/.test(stage.password)) {
      throw new Error("Invalid member role stage");
    }
    if (!process.env.DIRECT_URL) throw new Error("A separate migration/admin DIRECT_URL is required");
    if (existsSync(path.join(directory, "member-runtime.env"))) throw new Error("Runtime stage already exists");
    const runtimeUrl = runtimeDatabaseUrl(process.env.DATABASE_URL || process.env.DIRECT_URL, stage.login, stage.password);
    db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL, log: [] });
    const result = await provisionMemberRuntimeRole(db, "public", stage.login, stage.password);
    writeFileSync(path.join(directory, "member-runtime.env"), `MEMBER_DATABASE_URL="${runtimeUrl}"\n`,
      { mode: 0o600, flag: "wx" });
    console.log(JSON.stringify({ ok: true, mode: "role-created", ...result,
      runtimeEnvStaged: true, runtimeSwitched: false }));
  }
} catch {
  console.error("FAIL member role staging; no credentials displayed and no runtime environment switched");
  process.exitCode = 1;
} finally { await db?.$disconnect(); }
