import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { port, projectId } from "./scripts/local.mjs";
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "glyphian-local",
      configureServer(server) {
        const session = randomUUID();
        server.middlewares.use("/__glyphian", (_req, res) => {
          res.setHeader("x-glyphian", projectId);
          res.setHeader("Cache-Control", "no-store");
          res.end(session);
        });
        const trigger = resolve(".glyphian-restart");
        server.watcher.on("all", (event, file) => {
          if (resolve(file) === trigger && ["add", "change"].includes(event))
            void server.restart();
        });
      },
    },
  ],
  resolve: { alias: { "@": resolve("src") } },
  server: { host: "127.0.0.1", port, strictPort: true },
});
