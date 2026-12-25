import { hash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import svelte from "@astrojs/svelte";
import fonts from "./scripts/fonts.mjs";
import site from "./src/_data/site.json" with { type: "json" };

export default defineConfig({
  site: site.url,
  output: "static",
  integrations: [fonts(), svelte()],
  vite: {
    build: { assetsInlineLimit: 0 },
    plugins: [{
      name: "site-fonts:version",
      apply: "serve",
      enforce: "post",
      // 开发服务器重启后 HMR 时间戳会丢失，用内容指纹避免复用旧字体。
      transform(code, id) {
        if (!id.split("?")[0].endsWith("/src/assets/css/base.css")) return;
        return code.replace(/\/src\/assets\/fonts\/(?:yuanti|GunShi)\.woff2(?=['")])/g, (url) => {
          const version = hash("sha256", readFileSync(url.slice(1))).slice(0, 12);
          return `${url}?subset=${version}`;
        });
      },
    }],
  },
});
