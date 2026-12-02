import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/lib/supabase/service.ts",
      "src/lib/security/rate-limit.ts",
      "src/app/api/uploads/**",
      "src/app/api/submissions/download/**",
      "src/app/api/cron/**",
      "src/app/api/admin/erase-team/**",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/supabase/service",
              message:
                "Service-role Supabase module may only be imported in approved server route handlers and rate-limit.",
            },
          ],
          patterns: [
            {
              group: ["**/supabase/service", "**/supabase/service.*"],
              message:
                "Service-role Supabase module may only be imported in approved server route handlers and rate-limit.",
            },
          ],
        },
      ],
    },
  },
]);

export default eslintConfig;
