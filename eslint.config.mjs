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
    // Built by `serwist build`, minified, and never edited by hand. Linting it
    // buried the app's own findings under ~90 warnings from generated code.
    "public/sw.js",
  ]),
  {
    rules: {
      /**
       * Every hit for this rule in this app is the same deliberate pattern:
       * an effect that kicks off an async Supabase read and sets state once
       * the await resolves, plus a realtime subscription alongside it.
       *
       * That is the "synchronise with an external system" case effects exist
       * for, but the rule traces into the async loader and reports it anyway.
       * Reads are client-side on purpose here — that is what gives us live
       * updates without a polling layer — so the pattern is not going away.
       */
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);

export default eslintConfig;
