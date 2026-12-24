import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Sitio web público: proyecto Astro aparte (sitio/).
    "sitio/**",
    // Código de herramientas y temporales de Supabase: fuera del lint de la app.
    ".agents/**",
    ".claude/**",
    "supabase/.temp/**",
    // App móvil (Expo): tiene su propio tsconfig, jest y lint.
    "mobile/**",
  ]),
]);

export default eslintConfig;
