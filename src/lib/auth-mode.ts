import { json } from "./http";

export function passwordLoginEnabled(env: NodeJS.ProcessEnv = process.env) {
  // Unknown explicit modes fail closed instead of accidentally re-enabling a
  // password surface. The default preserves existing installations until cutover.
  return !env.AUTH_MODE || env.AUTH_MODE === "mixed";
}
export function passwordAuthError() {
  return passwordLoginEnabled() ? null : json({
    error: "ระบบนี้เข้าสู่ระบบด้วย Google เท่านั้น",
    code: "PASSWORD_AUTH_DISABLED",
  }, 403);
}
