// 夜盘徽标的涨跌相对正股上一收盘。24 小时涨跌含上一个正式盘,方向常常相反,不能当夜盘涨跌。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { translate } from "../../../lib/i18n/index.ts";
import { nightGap } from "../../../lib/nightquotes.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

test("隐含跳空 = 永续价 / 正股上一收盘 - 1", () => {
  // 正股当天跌 5% 收在 95,之后永续回到 96:夜盘是涨,24 小时涨跌仍是跌
  const nq = { mark: 96, chg24h: -0.04, fundingApr: null, volUsd: null, hlSymbol: "X" };
  assert.ok(Math.abs(nightGap(nq, 95) - 0.010526) < 1e-6);
  assert.equal(nightGap(nq, null), null);
  assert.equal(nightGap(nq, 960), null);              // 拆股当天:永续已按 1 拆 10 换算,正股收盘价还没有
});

test("夜盘徽标、信号雷达、首页的异动条与热力图都不用 24 小时涨跌", () => {
  for (const file of ["symbol/SymbolHeader.tsx", "SignalRadar.tsx", "home/MoverBars.tsx", "Heatmap.tsx"]) {
    assert.doesNotMatch(readFileSync(path.join(root, "components", file), "utf8"), /chg24h/, file);
  }
  for (const lang of ["en", "zh"]) assert.doesNotMatch(translate(lang, "widgets.radar.nightTip"), /24h/);
});
