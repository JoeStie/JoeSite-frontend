import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fontText, missingHan } from '../scripts/fonts.mjs';

for (const [name, text] of Object.entries(fontText())) {
  test(`${name} 字体子集覆盖导航和标题使用的汉字`, () => {
    const font = readFileSync(`src/assets/fonts/${name}.woff2`);
    assert.equal(missingHan(font, text), '');
  });
}
