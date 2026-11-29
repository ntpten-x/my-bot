import { expect, it } from "vitest";
import type { NextConfig } from "next";
import {
  PHASE_DEVELOPMENT_SERVER,
  PHASE_PRODUCTION_BUILD,
  PHASE_PRODUCTION_SERVER,
} from "next/constants";
import nextConfig from "../../next.config";

function configForPhase(phase: string): NextConfig {
  const config = nextConfig as NextConfig | ((phase: string) => NextConfig);
  return typeof config === "function" ? config(phase) : config;
}

it("keeps development assets outside the directory cleaned by production builds", () => {
  const dev = configForPhase(PHASE_DEVELOPMENT_SERVER).distDir ?? ".next";
  const build = configForPhase(PHASE_PRODUCTION_BUILD).distDir ?? ".next";
  expect(dev).toBe(".next-dev");
  expect(build).toBe(".next");
  expect(dev.startsWith(`${build}/`)).toBe(false);
});

it("preserves the production output expected by existing launchers and packages", () => {
  expect(configForPhase(PHASE_PRODUCTION_SERVER).distDir ?? ".next").toBe(".next");
  expect(configForPhase(PHASE_PRODUCTION_BUILD).distDir ?? ".next").toBe(".next");
});
