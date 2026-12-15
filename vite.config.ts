import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  build: {
    rolldownOptions: {
      devtools:
        process.env.ANALYZE_BUILD === "1" ? { mode: "report" } : undefined,
    },
  },
  plugins: [
    devtools(),
    tailwindcss(),
    tanstackStart({
      importProtection: {
        client: {
          // Do not allow clients to import these server-only packages/modules
          specifiers: [/^drizzle-orm(?:\/|$)/, /^pg(?:\/|$)/],
          files: ["**/*.server.*", "**/db/**"],
        },
      },
    }),
    viteReact(),
  ],
});

export default config;
