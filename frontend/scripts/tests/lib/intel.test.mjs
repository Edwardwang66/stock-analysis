// 情报页的数字格式与涨跌颜色。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { holdingLabel } from "../../../components/intel/helpers.ts";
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

test("走势卡的涨跌用随配色对调的 --up/--down,不用状态色", () => {
  const spark = readFileSync(new URL("../../../components/intel/Spark.tsx", import.meta.url), "utf8");
  assert.ok(spark.includes("var(--up)") && spark.includes("var(--down)") && !spark.includes("helpers"));
});
