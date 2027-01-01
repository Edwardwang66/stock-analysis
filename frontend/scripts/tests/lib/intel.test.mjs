// 情报页的数字格式、涨跌颜色与逐数据的新鲜度。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { currentSources, holdingLabel } from "../../../components/intel/helpers.ts";
import { fmtValuation } from "../../../lib/price.ts";
import { translate } from "../../../lib/i18n/index.ts";

test("以十亿美元计的估值不能当成股价", () => {
  assert.equal(fmtValuation(1485.1), "$1.485T");
  assert.equal(fmtValuation(965.8), "$965.8B");
});

test("13F 持仓类型按当前语言显示", () => {
  const label = (lang, type) => holdingLabel((key) => translate(lang, key), type);
  assert.deepEqual(["股票", "Call", "Put(看空)"].map((x) => label("en", x)), ["Stock", "Call", "Put"]);
  assert.deepEqual(["股票", "Call", "Put(看空)"].map((x) => label("zh", x)), ["正股", "看涨", "看跌"]);
});

// 2026-12-31 22:36 UTC 市场状态发布之后,health.json 还是 21:04 那次审计的结果
test("新鲜度徽标:审计之后又更新过的数据以索引为准,其余沿用审计", () => {
  const old = { exists: true, asof: "2026-12-30", sessions_behind: 1, level: "ok" }, now = { exists: true, asof: "2026-12-31", sessions_behind: 0 };
  const health = { checked_at: "2026-12-31T21:04:30Z", sources: { market_state: old, screener: old, funds_13f: old } };
  const idx = { updated_at: "2026-12-31T22:36:04Z", freshness: { sources: { market_state: now, screener: { ...old, level: undefined }, funds_13f: { exists: false } } } };
  assert.deepEqual(currentSources(health, idx), { market_state: now, screener: old, funds_13f: old });
  assert.deepEqual(currentSources(health, { ...idx, updated_at: "2026-12-31T21:00:00Z" }), health.sources);   // 索引比审计旧
  assert.deepEqual(currentSources(health, null), health.sources);
});

test("走势卡的涨跌用随配色对调的 --up/--down,不用状态色", () => {
  const spark = readFileSync(new URL("../../../components/intel/Spark.tsx", import.meta.url), "utf8");
  assert.ok(spark.includes("var(--up)") && spark.includes("var(--down)") && !spark.includes("helpers"));
});
