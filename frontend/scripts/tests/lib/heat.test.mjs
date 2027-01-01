// 热力图瓦片的文字对比度:两种主题、涨跌两个方向、全部强度都不低于 4.5:1。色值直接读 app/globals.css。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { heatShare } from "../../../lib/heat.ts";

const css = readFileSync(new URL("../../../app/globals.css", import.meta.url), "utf8");
const block = (selector) => css.slice(css.indexOf(selector), css.indexOf("}", css.indexOf(selector)));
const themes = { light: block(":root {"), dark: block(':root[data-theme="dark"] {') };
const rgb = (theme, name) => themes[theme].match(new RegExp(`--${name}: #([0-9a-f]{6})`))[1].match(/../g).map((x) => parseInt(x, 16));
const luminance = (c) => c.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("瓦片文字在任何强度下都看得清", () => {
  for (const theme of ["light", "dark"]) {
    for (const color of ["green", "red"]) {
      for (let strength = 0; strength <= 1.2; strength += 0.05) {
        const share = heatShare(strength) / 100;
        const tile = rgb(theme, color).map((v, i) => v * share + rgb(theme, "panel")[i] * (1 - share));
        const ratio = contrast(rgb(theme, "text"), tile);
        assert.ok(ratio >= 4.5, `${theme} ${color} 强度 ${strength.toFixed(2)}: ${ratio.toFixed(2)}`);
      }
    }
    assert.ok(contrast(rgb(theme, "muted"), rgb(theme, "panel-2")) >= 4.5, `${theme} 没有数据的瓦片`);
  }
});

test("强度越大颜色越深,跌与涨同样深浅", () => {
  assert.deepEqual([0, 0.5, 1, 3].map(heatShare), [15, 35, 55, 55]);
  assert.equal(heatShare(-0.5), heatShare(0.5));
});
