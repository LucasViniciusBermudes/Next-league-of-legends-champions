// Configuração do ESLint (padrão do create-next-app): regras de Core Web
// Vitals + TypeScript do eslint-config-next. Só ajustamos os ignores pra
// manter os defaults explícitos (nada de código-fonte do projeto é
// ignorado, só as pastas geradas por build e o arquivo de tipos do Next).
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
  ]),
]);

export default eslintConfig;
