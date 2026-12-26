import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// For tests: ATELIER_QUIET=1 keeps open pages as they are when files change, and
// ATELIER_CACHE gives each of several servers its own cache.
const quiet = Boolean(process.env.ATELIER_QUIET);

export default defineConfig({
  plugins: [react()],
  cacheDir: process.env.ATELIER_CACHE,
  build: {
    rollupOptions: {
      output: {
        // Fontsource ships extensionless license files. A trailing dot is invalid in Windows paths.
        assetFileNames: (asset) => asset.names.includes("LICENSE")
          ? "assets/[name]-[hash].txt"
          : "assets/[name]-[hash][extname]",
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    hmr: quiet ? false : undefined,
    fs: { strict: !quiet },
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3847",
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3847",
        changeOrigin: true,
      },
    },
  },
});
