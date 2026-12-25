/**
 * 在 Astro 解析资源前生成字体子集，保证 dev 与 build 都能拿到文件。
 * 生成逻辑见 scripts/font-subset.mjs，字体清单见 src/assets/fonts/fonts.json。
 */
import { generateFontSubsets } from "../scripts/font-subset.mjs";

export default function fontSubset() {
    let done = null;
    return {
        name: "joesite:font-subset",
        hooks: {
            // config:setup 在 dev 启动和 build 开始时各执行一次，早于 Vite 处理 CSS 里的 url()
            "astro:config:setup": async ({ logger }) => {
                done ??= generateFontSubsets({ logger });
                await done;
            },
        },
    };
}
