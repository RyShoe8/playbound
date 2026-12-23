import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  // One icon style everywhere: see src/components/icons.
  {
    files: ["src/**/*.{ts,tsx}"],
    // Rebuilt with their own icons in the hosting page rework.
    ignores: ["src/app/hosting/page.tsx", "src/components/hosting/HostingCatalogs.tsx", "src/components/hosting/HostingSections.tsx"],
    rules: { "no-restricted-imports": ["error", { name: "lucide-react", message: "Use @/components/icons." }] },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
