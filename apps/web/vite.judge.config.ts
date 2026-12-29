import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const server = { host: "127.0.0.1", port: 4300, strictPort: true };

/** The recorded report as a static site. Relative paths, so it works from any folder on any host. */
export default defineConfig({
  root: "judge",
  base: "./",
  publicDir: "site",
  plugins: [react()],
  build: {
    outDir: "../dist-judge",
    emptyOutDir: true,
    // Keeps the evidence files as real downloads instead of data URLs.
    assetsInlineLimit: 0,
  },
  server: { ...server, fs: { allow: ["../../.."] } },
  preview: server,
});
