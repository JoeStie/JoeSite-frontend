import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { create as openFont } from "fontkit";
import { collectSourceChars, generateFontSubsets, readManifest } from "../scripts/font-subset.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const FONT_DIR = path.join(ROOT, "src", "assets", "fonts");

function charSet(buffer) {
  return new Set(openFont(buffer).characterSet);
}

test("字体子集：源站文本里所有可渲染字符都保留", async (t) => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "joesite-fonts-"));
  t.after(() => fs.rmSync(outDir, { recursive: true, force: true }));

  const results = await generateFontSubsets({ fontDir: FONT_DIR, outDir, force: true, logger: null });
  const corpus = collectSourceChars();
  const manifest = readManifest(FONT_DIR);

  assert.equal(results.length, manifest.fonts.length);

  for (const font of manifest.fonts) {
    const source = fs.readFileSync(path.join(FONT_DIR, font.source));
    const out = fs.readFileSync(path.join(outDir, font.output));
    const sourceChars = charSet(source);
    const rendered = [...corpus].filter((ch) => sourceChars.has(ch.codePointAt(0)));
    const kept = charSet(out);

    assert.ok(rendered.length > 0, `${font.family} 源字体在站点文本里没有任何可用字符`);
    for (const ch of rendered) {
      assert.ok(kept.has(ch.codePointAt(0)), `${font.family} 缺少字符 ${JSON.stringify(ch)}`);
    }

    assert.equal(out.subarray(0, 4).toString("latin1"), "wOF2", `${font.family} 产物不是 woff2`);
    if (font.source.endsWith(".ttf")) {
      assert.ok(out.length * 3 < source.length, `${font.family} 子集没有明显变小`);
      const tables = Object.keys(openFont(out).directory.tables);
      assert.ok(!tables.includes("fpgm") && !tables.includes("prep"), `${font.family} 仍带 TrueType hinting`);
    }
  }
});

test("字体子集：font.css 引用的字体都由清单生成", async (t) => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "joesite-fonts-"));
  t.after(() => fs.rmSync(outDir, { recursive: true, force: true }));

  const manifest = readManifest(FONT_DIR);
  const outputs = new Set(manifest.fonts.map((font) => font.output));
  const css = fs.readFileSync(path.join(ROOT, "src", "assets", "css", "font.css"), "utf8");
  const urls = [...css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map(([, url]) => path.basename(url));

  assert.ok(urls.length > 0);
  for (const url of urls) {
    assert.ok(outputs.has(url), `font.css 引用的 ${url} 不在 fonts.json 里`);
  }

  // 清单里的每个产物都必须真的能生成，且与 CSS 声明的家族对应
  await generateFontSubsets({ fontDir: FONT_DIR, outDir, force: true, logger: null });
  for (const font of manifest.fonts) {
    assert.ok(fs.statSync(path.join(outDir, font.output)).size > 0);
    if (urls.includes(font.output)) {
      assert.match(css, new RegExp(`font-family:\\s*['"]${font.family}['"]`));
    }
  }
});

test("字体子集：源文件与字符集未变时复用上次结果", async (t) => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "joesite-fonts-"));
  t.after(() => fs.rmSync(outDir, { recursive: true, force: true }));

  const first = await generateFontSubsets({ fontDir: FONT_DIR, outDir, force: true, logger: null });
  const bytes = new Map(first.map((r) => [r.output, fs.readFileSync(path.join(outDir, r.output))]));

  const second = await generateFontSubsets({ fontDir: FONT_DIR, outDir, logger: null });
  for (const result of second) {
    assert.equal(result.skipped, true, `${result.family} 应命中缓存`);
    assert.ok(fs.readFileSync(path.join(outDir, result.output)).equals(bytes.get(result.output)));
  }
});
