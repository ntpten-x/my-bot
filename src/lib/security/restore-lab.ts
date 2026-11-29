export function allowedRestoreLab(value: string, env: NodeJS.ProcessEnv = process.env) {
  const base = new URL(value);
  if (!["postgres:", "postgresql:"].includes(base.protocol)) return false;
  const socket = base.searchParams.get("host") || "";
  if (base.hostname !== "localhost" && base.hostname !== "127.0.0.1") return false;
  if (base.hostname === "localhost" && /^\/tmp\/mybot-cadence-pg-[A-Za-z0-9]+$/.test(socket)) return true;
  if (base.hostname === "localhost" && /^\/tmp\/opencode\/mybot-identity-pg-[A-Za-z0-9]+$/.test(socket)
    && base.port === "55440" && base.pathname === "/mybot_identity" && base.username === "mybot_test") return true;
  if (base.hostname === "localhost" && /^\/tmp\/opencode\/mybot-security-pg-[A-Za-z0-9]+$/.test(socket)
    && base.port === "55441" && base.pathname === "/mybot_lab" && base.username === "mybot_lab") return true;
  return env.CI === "true" && env.MYBOT_TEST_LAB === "1" && !socket && base.port === "5432" && base.pathname === "/postgres";
}
