import { build } from "vite";
await build({
  configFile: false,
  publicDir: false,
  build: {
    outDir: "public/sdk",
    emptyOutDir: false,
    lib: {
      entry: "src/sdk.ts",
      name: "Glyphian",
      formats: ["iife", "es"],
      fileName: (f) => "glyphian." + f + ".js",
    },
  },
});
