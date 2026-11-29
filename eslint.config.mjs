import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      ".next-dev/**",
      // Other worktrees (and their generated builds) have their own lint scope.
      ".worktrees/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
      "scripts/verify-ui-local.js",
      "data/**",
      ".playwright-cli/**",
      ".playwright-mcp/**",
    ],
  },
  {
    // UMD helpers shared by the extension (importScripts) and Node tests (require).
    files: ["extension/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];

export default eslintConfig;
