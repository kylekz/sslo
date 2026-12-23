import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // 3000 belongs to cosmo-web and 8080 to the game server, so all of them can run together
  server: { port: 3100, strictPort: true },
  resolve: { tsconfigPaths: true },
  ssr: { external: ["bun"] },
  optimizeDeps: { exclude: ["bun"] },
  plugins: [
    tanstackStart({
      importProtection: {
        // Everything that can reach the database stays out of the browser
        client: { specifiers: [/^@sslo\/(auth|database)(\/|$)/] },
      },
    }),
    tailwindcss(),
    react({ compiler: true }),
  ],
});
