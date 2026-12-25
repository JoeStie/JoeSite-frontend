import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { create } from 'fontkitten';
import subsetFont from 'subset-font';

const config = 'fonts.private.json';
const site = 'src/_data/site.json';
const controls = 'src/components/SiteControls.astro';
const read = (file) => readFileSync(file, 'utf8');

// Only collect text rendered in these two faces, not blog posts or page metadata.
export function fontText() {
  const home = read('src/pages/index.astro');
  const labels = JSON.parse(read(site)).nav.map(({ label }) => label).join('');
  const titles = globSync('src/pages/**/*.astro').flatMap((file) =>
    Array.from(read(file).matchAll(/\bpageTitle\s*=\s*["']([^"']+)["']/g), (match) => match[1])
  );
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  return {
    yuanti: ascii + labels + home.match(/class="home-welcome"[^>]*>([^<]*)/)[1]
      + read(controls).match(/id="loading_text"[^>]*>([^<]*)/)[1],
    GunShi: ascii + titles.join('') + home.match(/class="home-headline"[^>]*>([^<]*)/)[1],
  };
}

export function missingHan(buffer, text) {
  const font = create(buffer);
  return [...new Set(text)].filter((ch) => /\p{Script=Han}/u.test(ch) && !font.hasGlyphForCodePoint(ch.codePointAt(0))).join('');
}

async function updateFonts(logger) {
  const sources = existsSync(config) ? JSON.parse(read(config)) : {};
  let changed = false;
  for (const [name, text] of Object.entries(fontText())) {
    const output = `src/assets/fonts/${name}.woff2`;
    const old = existsSync(output) ? readFileSync(output) : null;
    const source = sources[name];
    if (source && !existsSync(source)) logger.warn(`${name}: 请检查 ${config} 中的字体路径`);
    const next = source && existsSync(source)
      ? await subsetFont(readFileSync(source), text, { targetFormat: 'woff2' })
      : old;
    if (!next) throw new Error(`缺少 ${output}，请在 ${config} 中配置 ${name}`);
    const missing = missingHan(next, text);
    if (missing) {
      logger.warn(`${name} 缺字：${missing}。请在 ${config} 中配置完整字体。`);
      continue;
    }
    if (!next.equals(old)) {
      writeFileSync(output, next);
      logger.info(`已更新 ${output}`);
      changed = true;
    }
  }
  return changed;
}

export default function fonts() {
  return {
    name: 'site-fonts',
    hooks: {
      async 'astro:config:setup'({ command, logger, updateConfig }) {
        if (command !== 'dev' && command !== 'build') return;
        await updateFonts(logger);
        if (command !== 'dev') return;
        updateConfig({ vite: { plugins: [{
          name: 'site-fonts:watch',
          async handleHotUpdate({ file, server }) {
            const path = relative(process.cwd(), file).split(sep).join('/');
            if (![site, controls, config].includes(path) && !/^src\/pages\/.*\.astro$/.test(path)) return;
            if (await updateFonts(logger)) server.ws.send({ type: 'full-reload' });
          },
        }] } });
      },
    },
  };
}
