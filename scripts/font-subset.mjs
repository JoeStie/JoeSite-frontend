#!/usr/bin/env node
/**
 * 构建期字体子集化。
 *
 * 全量字体放在 src/assets/fonts/full/，只作为源文件，永远不会被打包。
 * 每次 `astro build`（以及 `astro dev` 启动）时，按下面的规则生成
 * src/assets/fonts/<output>.woff2，CSS 只引用生成结果：
 *
 * - 字符集 = fonts.json 里的 alwaysInclude 码位区间 ∪ src/ 下所有文本文件出现的字符；
 * - 字体里没有的字符会被 HarfBuzz 自动丢弃，所以同一条扫描结果可以喂给全部字体；
 * - 子集化后同一次调用内直接编码为 woff2（Brotli 压缩），并默认剥离 TrueType hinting，
 *   体积与 `pyftsubset --flavor=woff2` 相当；需要保留 hinting 的字体在 fonts.json 里写 "keepHinting": true；
 * - 生成物按「源文件内容 + 字符集 + 编码选项」做缓存，未变化时跳过，dev 重启几乎零开销。
 *
 * 用法：
 *   node scripts/font-subset.mjs [--force] [--out <目录>]
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import subsetFont from "subset-font";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_FONT_DIR = path.join(ROOT, "src", "assets", "fonts");
const CORPUS_DIR = path.join(ROOT, "src");
const CACHE_FILE = path.join(ROOT, "node_modules", ".cache", "joesite-font-subset.json");

/** 编码选项变化时递增，强制旧缓存失效。 */
const SUBSET_VERSION = 2;

/** 参与字符统计的文本后缀；字体、图片等二进制目录不会进入。 */
const TEXT_EXTENSIONS = new Set([
    ".astro", ".svelte", ".html", ".md", ".mdx", ".js", ".mjs", ".ts",
    ".json", ".css", ".txt", ".xml", ".yml", ".yaml",
]);
/** src 下这些目录只放二进制资源，不参与字符统计。 */
const SKIP_DIRS = new Set(["fonts", "images"]);

function walk(dir, files) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
            if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), files);
        } else if (TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
            files.push(path.join(dir, entry.name));
        }
    }
    return files;
}

function expandRange(spec) {
    const [start, end = start] = spec.split("-");
    const from = parseInt(start, 16);
    const to = parseInt(end, 16);
    let out = "";
    for (let cp = from; cp <= to; cp++) {
        // 跳过代理区，避免产出非法码位
        if (cp >= 0xd800 && cp <= 0xdfff) continue;
        out += String.fromCodePoint(cp);
    }
    return out;
}

/** 扫描 src/ 下所有文本文件的可见字符（跳过控制符）。 */
export function collectSourceChars() {
    const chars = new Set();
    for (const file of walk(CORPUS_DIR, [])) {
        for (const ch of fs.readFileSync(file, "utf8")) {
            const cp = ch.codePointAt(0);
            if (cp >= 0x20 && !(cp >= 0x7f && cp <= 0x9f)) chars.add(ch);
        }
    }
    return chars;
}

function buildCharset(manifest) {
    const chars = collectSourceChars();
    for (const spec of manifest.alwaysInclude ?? []) {
        for (const ch of expandRange(spec)) chars.add(ch);
    }
    for (const ch of manifest.extraChars ?? "") chars.add(ch);
    return [...chars].sort().join("");
}

export function readManifest(fontDir) {
    const manifestPath = path.join(fontDir, "fonts.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (!Array.isArray(manifest.fonts) || manifest.fonts.length === 0) {
        throw new Error(`${manifestPath}: fonts 不能为空`);
    }
    for (const font of manifest.fonts) {
        if (!font.family || !font.source || !font.output) {
            throw new Error(`${manifestPath}: 每个字体条目都需要 family / source / output`);
        }
        if (!fs.existsSync(path.join(fontDir, font.source))) {
            throw new Error(`${manifestPath}: 找不到 ${font.family} 的源文件 ${font.source}`);
        }
    }
    return manifest;
}

function readCache() {
    try {
        return JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    } catch {
        return {};
    }
}

function writeCache(cache) {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
}

/**
 * 生成全部字体子集。
 * @returns {Promise<Array<{family: string, output: string, sourcePath: string,
 *   sourceBytes: number, outBytes: number, skipped: boolean}>>}
 */
export async function generateFontSubsets({
    fontDir = DEFAULT_FONT_DIR,
    outDir = fontDir,
    force = false,
    logger = console,
} = {}) {
    const manifest = readManifest(fontDir);
    const charset = buildCharset(manifest);
    const cache = readCache();
    const results = [];

    fs.mkdirSync(outDir, { recursive: true });

    for (const font of manifest.fonts) {
        const sourcePath = path.join(fontDir, font.source);
        const outPath = path.join(outDir, font.output);
        const source = fs.readFileSync(sourcePath);
        const key = crypto
            .createHash("sha256")
            .update(source)
            .update(charset)
            .update(`${SUBSET_VERSION}:${font.keepHinting ? "hint" : "nohint"}`)
            .digest("hex");

        let skipped = false;
        if (!force && cache[font.family] === key && fs.existsSync(outPath)) {
            skipped = true;
        } else {
            const subset = await subsetFont(source, charset, {
                targetFormat: "woff2",
                noHinting: !font.keepHinting,
            });
            // HarfBuzz 输出必须真的是 woff2 容器，避免把裸 sfnt 打进产物
            if (subset.subarray(0, 4).toString("latin1") !== "wOF2") {
                throw new Error(`${font.family}: 子集输出不是 woff2`);
            }
            fs.writeFileSync(outPath, subset);
            cache[font.family] = key;
        }

        const outBytes = fs.statSync(outPath).size;
        results.push({
            family: font.family,
            output: font.output,
            sourcePath,
            sourceBytes: source.length,
            outBytes,
            skipped,
        });
        logger?.info?.(
            `[font-subset] ${font.family}: ${(source.length / 1024).toFixed(1)} KB -> ` +
                `${(outBytes / 1024).toFixed(1)} KB woff2${skipped ? "（缓存命中）" : ""}`,
        );
    }

    writeCache(cache);
    return results;
}

async function main() {
    const { values } = parseArgs({
        options: {
            force: { type: "boolean", default: false },
            out: { type: "string" },
        },
    });
    await generateFontSubsets({
        outDir: values.out ? path.resolve(values.out) : DEFAULT_FONT_DIR,
        force: values.force,
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await main();
}
