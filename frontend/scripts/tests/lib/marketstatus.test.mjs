// 市场状态:美股按交易日历,其他市场看今天交易时段内有没有新成交。时刻都取自 2026 年底的真实休市安排。
import assert from "node:assert/strict";
import test from "node:test";

import { INDEX_SYMBOLS } from "../../../lib/markets.ts";
import { marketStatus, noteTrade, pastSession, phaseOf } from "../../../lib/marketstatus.ts";

const ms = (iso) => Date.parse(iso);
const sec = (iso) => Date.parse(iso) / 1000;
const check = (rows) => {
  for (const [market, now, trade, expected] of rows) {
    assert.equal(phaseOf(market, ms(now), trade && sec(trade)), expected, `${market} ${now} 最新成交 ${trade ?? "无"}`);
  }
};

test("美股:休市日全天休市,提前收盘日 13:00 收盘、盘后到 17:00", () => {
  check([
    ["US", "2027-01-01T15:00:00Z", null, "closed"], // 元旦
    ["US", "2027-01-01T10:00:00Z", null, "closed"],
    ["US", "2025-01-09T16:00:00Z", null, "closed"], // 国葬日
    ["US", "2026-12-24T17:59:00Z", null, "open"],   // 平安夜 12:59
    ["US", "2026-12-24T18:00:00Z", null, "post"],
    ["US", "2026-12-24T21:59:00Z", null, "post"],
    ["US", "2026-12-24T22:00:00Z", null, "closed"],
    ["US", "2026-12-31T08:59:00Z", null, "closed"], // 普通交易日
    ["US", "2026-12-31T09:00:00Z", null, "pre"],
    ["US", "2026-12-31T14:30:00Z", null, "open"],
    ["US", "2026-12-31T21:00:00Z", null, "post"],
    ["US", "2027-01-01T01:00:00Z", null, "closed"], // 美东仍是 12-31 20:00
    ["US", "2027-01-02T16:00:00Z", null, "closed"], // 周六
  ]);
});

test("其他市场:节假日从开盘算起 45 分钟后按休市显示,午休时也是", () => {
  check([
    ["DE", "2026-12-31T08:44:00Z", "2026-12-30T13:08:00Z", "open"],   // 德国 12-31 休市,09:44 还看不出来
    ["DE", "2026-12-31T08:46:00Z", "2026-12-30T13:08:00Z", "closed"],
    ["JP", "2026-12-31T03:00:00Z", "2026-12-30T06:30:00Z", "closed"], // 12:00 是午休时段,但今天没开过市
    ["KR", "2026-12-31T05:00:00Z", "2026-12-30T06:30:00Z", "closed"],
    ["CN", "2026-10-01T03:00:00Z", "2026-09-30T07:00:00Z", "closed"], // 国庆
  ]);
});

test("其他市场:半日市在收盘 45 分钟后按已收盘显示", () => {
  check([
    ["GB", "2026-12-31T13:19:00Z", "2026-12-31T12:35:00Z", "open"], // 伦敦 12:30 提前收盘
    ["GB", "2026-12-31T13:21:00Z", "2026-12-31T12:35:00Z", "closed"],
    ["HK", "2026-12-31T04:30:00Z", "2026-12-31T04:08:00Z", "lunch"], // 港股只开上午,中午先当成午休
    ["HK", "2026-12-31T05:46:00Z", "2026-12-31T04:08:00Z", "closed"],
  ]);
});

test("普通交易日不受影响:刚开盘、午休前后、长假后第一天", () => {
  check([
    ["HK", "2026-12-30T01:35:00Z", "2026-12-29T08:08:00Z", "open"],  // 开盘 5 分钟,报价还是昨天的
    ["HK", "2026-12-30T02:15:00Z", "2026-12-30T01:55:00Z", "open"],  // 延迟 20 分钟
    ["HK", "2026-12-30T04:55:00Z", "2026-12-30T04:00:00Z", "lunch"],
    ["HK", "2026-12-30T05:15:00Z", "2026-12-30T04:00:00Z", "open"],  // 午休 60 分钟不算,实际只静了 15 分钟
    ["CN", "2026-12-30T05:10:00Z", "2026-12-30T03:30:00Z", "open"],
    ["JP", "2027-01-05T00:30:00Z", "2026-12-30T06:30:00Z", "open"],
    ["DE", "2026-12-30T16:29:00Z", "2026-12-30T16:10:00Z", "open"],
    ["DE", "2026-12-30T16:30:00Z", "2026-12-30T16:15:00Z", "closed"],
    ["GB", "2026-12-30T07:59:00Z", "2026-12-29T16:35:00Z", "closed"],
  ]);
});

test("报价还没加载时只按钟点判断;不认识的市场没有状态", () => {
  check([
    ["DE", "2026-12-31T10:00:00Z", null, "open"],
    ["DE", "2027-01-02T10:00:00Z", null, "closed"],
    ["XX", "2026-12-31T10:00:00Z", null, null],
  ]);
  assert.deepEqual(marketStatus("XX", "en"), { open: false, label: "" });
  assert.deepEqual(marketStatus("CRYPTO", "en"), { open: true, label: "24h" });
});

test("状态取同一市场里最新的一笔成交,个别停牌标的不影响整个市场", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: ms("2026-12-30T11:00:00Z") });
  assert.equal(marketStatus("GB", "en").label, "Open");
  noteTrade("GB:HALT", sec("2026-11-06T15:00:00Z"));
  assert.equal(marketStatus("GB", "en").label, "Closed");
  noteTrade("GB:SHEL", sec("2026-12-30T10:45:00Z"));
  noteTrade("GB:HALT", sec("2026-11-06T15:00:00Z"));
  noteTrade("GB:NEW", undefined);
  assert.equal(marketStatus("GB", "en").label, "Open");
  assert.equal(marketStatus("DE", "en").label, "Open");
});

test("涨跌不属于今天时给出日期:按交易所当地的日期比", () => {
  const at = (symbol, session, now) => pastSession(symbol, session, ms(now));
  assert.equal(at("US:AAPL", "2026-12-31", "2027-01-01T01:00:00Z"), null);      // 美东仍是 12-31
  assert.equal(at("US:AAPL", "2026-12-31", "2027-01-01T15:00:00Z"), "12-31");   // 元旦休市
  assert.equal(at("KR:000660", "2026-12-30", "2026-12-30T15:30:00Z"), "12-30"); // 首尔已是 12-31
  assert.equal(at("HK:0700", "2026-12-31", "2026-12-31T01:00:00Z"), null);
  assert.equal(at("CRYPTO:BTCUSDT", undefined, "2027-01-01T15:00:00Z"), null);  // 加密全天交易,没有交易日
  assert.equal(at("IDX:^N225", "2026-12-30", "2026-12-31T02:00:00Z"), "12-30"); // 指数按所在市场:东京 12-31 休市
  assert.equal(at("IDX:^GSPC", "2026-12-31", "2027-01-01T01:00:00Z"), null);
  for (const s of INDEX_SYMBOLS) assert.equal(at(s, "2026-12-30", "2027-01-01T12:00:00Z"), "12-30", s);
});

test("期货周末与休市日同样给出日期;晚上 18:00 换到下一个交易日后不算过去", () => {
  const at = (session, now) => pastSession("IDX:ES=F", session, ms(now));
  assert.equal(at("2026-12-31", "2027-01-01T01:30:00Z"), null);      // 元旦前夜 20:30,与同一条里的标普500 一致
  assert.equal(at("2026-12-31", "2027-01-01T15:00:00Z"), "12-31");
  assert.equal(at("2026-12-31", "2027-01-03T22:30:00Z"), "12-31");   // 周日 17:30,还没开盘
  assert.equal(at("2027-01-04", "2027-01-03T23:30:00Z"), null);      // 周日 18:30,已经是周一的交易日
  assert.equal(at("2027-01-04", "2027-01-04T15:00:00Z"), null);
});
