import react from "@vitejs/plugin-react";
import type { PluginOption } from "vite";
import { defineConfig } from "vitest/config";

const server = { host: "127.0.0.1", port: 4200, strictPort: true };

export default defineConfig(async ({ command, mode }) => {
  const plugins: PluginOption[] = [react()];

  if (mode === "mock") {
    if (command === "build") throw new Error("The mock engine is for development only and can't be built.");
    const { mockEngine } = await import("./dev/mock-engine.ts");
    plugins.push(mockEngine());
  }

  return {
    plugins,
    server,
    preview: server,
    test: { include: ["src/**/*.test.ts"], environment: "node" },
  };
});
