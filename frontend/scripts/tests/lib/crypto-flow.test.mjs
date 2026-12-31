// 加密资金流只覆盖最近 1000 笔成交:界面要写出笔数和实际时长,不能让人当成当日资金流。
import assert from "node:assert/strict";
import test from "node:test";

import { flowSpan, getCryptoFlow } from "../../../lib/crypto.ts";
import { translate } from "../../../lib/i18n/index.ts";
import { installFetch } from "./fake-fetch.mjs";

const T0 = Date.parse("2026-12-31T18:00:00Z");
/** n 笔成交均匀分布在 seconds 秒里,最后一笔大额主动买入。 */
const trades = (n, seconds) => Array.from({ length: n }, (_, i) => ({
  p: "49000", q: i === n - 1 ? "2" : "0.001", m: i % 2 === 0, T: T0 + Math.round((i / (n - 1)) * seconds * 1000),
}));
const t = (lang) => (key, vars) => translate(lang, key, vars);

test("时长取首末两笔成交的间隔,按长短用秒、分钟、小时", async () => {
  // 2026-12-31 18:12 UTC 实测:BTC 74 秒,ETH 152 秒,PEPE 2352 秒,ETC 11340 秒
  for (const [seconds, en, zh] of [[74, "74 s", "74 秒"], [152, "3 min", "3 分钟"], [2352, "39 min", "39 分钟"], [11340, "3.1 h", "3.1 小时"]]) {
    installFetch([[/aggTrades\?symbol=BTCUSDT&limit=1000$/, trades(1000, seconds)]]);
    const mf = await getCryptoFlow("BTCUSDT");
    assert.equal(mf.bars, 1000);
    assert.equal(flowSpan(mf, t("en")), en);
    assert.equal(flowSpan(mf, t("zh")), zh);
  }
});

test("标题写明笔数与时长,说明写明不是当日", () => {
  assert.equal(translate("zh", "widgets.moneyFlow.titleTrades", { n: 1000, span: "74 秒" }), "资金流向 · 最近 1000 笔成交,约 74 秒");
  assert.equal(translate("en", "widgets.moneyFlow.titleTrades", { n: 1000, span: "74 s" }), "Money flow · Latest 1000 trades, about 74 s");
  assert.match(translate("zh", "widgets.moneyFlow.noteCrypto"), /不是当日资金流/);
  assert.match(translate("en", "widgets.moneyFlow.noteCrypto"), /not the whole day/);
});
