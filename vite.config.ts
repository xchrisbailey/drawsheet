import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite-plus";

const testing = Boolean(process.env.VITEST);

export default defineConfig({
  resolve: { tsconfigPaths: true },
  server: { port: 3000 },
  plugins: testing
    ? []
    : [
        tailwindcss(),
        tanstackStart(),
        nitro({
          preset: "node-server",
          plugins: ["./src/server/migrate-plugin.ts", "./src/server/scheduler-plugin.ts"],
          rollupConfig: {
            onwarn(warning: { code?: string }, warn: (warning: { code?: string }) => void) {
              if (warning.code !== "MODULE_LEVEL_DIRECTIVE") {
                warn(warning);
              }
            },
          },
        }),
        viteReact(),
      ],
  test: {
    exclude: [
      "e2e/**",
      "bombadil/**",
      "bombadil-results/**",
      ".tear-failures/**",
      "node_modules/**",
      "dist/**",
      ".output/**",
    ],
    projects: [
      {
        extends: true,
        test: {
          name: "server",
          environment: "node",
          include: ["src/**/*.test.ts"],
          exclude: ["e2e/**", "node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "ui",
          environment: "jsdom",
          include: ["src/**/*.test.tsx"],
          exclude: ["e2e/**", "node_modules/**"],
          setupFiles: ["./src/test/setup-ui.ts"],
          css: false,
        },
      },
    ],
  },
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: [
      ...cloudflare.ignorePatterns,
      "**/routeTree.gen.ts",
      "drizzle/**",
      ".agents/**",
      ".output/**",
      ".tanstack/**",
      "bombadil-results/**",
      ".tear-failures/**",
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    overrides: [
      ...(cloudflare.overrides ?? []),
      {
        files: ["**/*.tsx", "**/*.jsx"],
        rules: {
          "typescript/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
        },
      },
    ],
  },
  fmt: {
    ignorePatterns: [
      "AGENTS.md",
      "CLAUDE.md",
      "GLOSSARY.md",
      "docs/**",
      ".agents/**",
      ".output/**",
      ".tanstack/**",
      "**/routeTree.gen.ts",
      "drizzle/**",
      "src/server/auth-schema.ts",
      "bombadil-results/**",
    ],
  },
});
