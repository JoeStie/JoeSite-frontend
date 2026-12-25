import { defineConfig } from "astro/config";
import svelte from "@astrojs/svelte";
import fontSubset from "./integrations/font-subset.mjs";
import site from "./src/_data/site.json" with { type: "json" };


export default defineConfig({
  site: site.url,
  output: "static",
  integrations: [svelte(), fontSubset()],
  vite: { build: { assetsInlineLimit: 0 } },
});
