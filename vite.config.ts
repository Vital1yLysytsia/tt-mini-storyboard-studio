import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const port = loadEnv(mode, process.cwd(), "API_PORT").API_PORT || "3001";
  return {
    root: "client",
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        "/api": {
          target: `http://127.0.0.1:${port}`,
          // Без цього сторінка не дізнається, що сервер зупинився: потік подій лишився б відкритим.
          configure: (proxy) => {
            proxy.on("proxyRes", (upstream, _req, res) => upstream.on("close", () => res.end()));
          },
        },
      },
    },
  };
});
