import "../src/lib/load-env";
import { PrismaClient } from "@prisma/client";
import { provisionRuntimeRole } from "../src/lib/security/runtime-role";
import { readSecurityStage, stageArgument } from "./lib/security-stage.mts";
let db: PrismaClient | undefined;
try {
  const { stage } = readSecurityStage(stageArgument());
  if (!process.argv.includes("--apply")) {
    console.log(JSON.stringify({ mode: "plan-only", login: stage.login, createsNewRoleOnly: true, changesExistingCredentials: false }));
  } else {
    if (!process.env.DIRECT_URL) throw new Error("Use a separate migration/admin connection");
    db = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL, log: [] });
    const result = await provisionRuntimeRole(db, "public", stage.login, stage.password);
    console.log(JSON.stringify({ ok: true, ...result, switchedRuntime: false }));
    console.log("Role created only. Verify the staged connection, back up/restore, and test Google before switching hosts. Never put DIRECT_URL into a web/worker runtime environment.");
  }
} catch { console.error("FAIL runtime role preparation; no password displayed; no runtime environment was switched"); process.exitCode = 1; }
finally { await db?.$disconnect(); }
