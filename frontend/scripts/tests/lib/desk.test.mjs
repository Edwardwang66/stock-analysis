// 总览与首页的纯函数:缠论信号的排列、13F 标签、简报状态、主表排序、盘中事件的时效。
import assert from "node:assert/strict";
import test from "node:test";

import { ALL_SECTORS, briefMark, buildRows, filterAndSort, rankChan } from "../../../components/desk/helpers.ts";
import { freshEvents } from "../../../components/home/helpers.ts";
import { etDate } from "../../../lib/etDate.ts";

test("缠论信号:自选池里的在前,各自从新到旧", () => {
  const signal = (symbol, kind, signal_date) => ({ symbol, kind, signal_date, price: 1 });
  const signals = [
    signal("US:WTW", "2S", "2026-12-30"), signal("US:NVDA", "3B", "2026-12-28"),
    signal("US:FOX", "1S", "2026-12-29"), signal("US:APP", "3B", "2026-12-30"),
  ];
  assert.deepEqual(rankChan(signals, ["US:NVDA", "US:APP"]).map((s) => s.symbol), ["US:APP", "US:NVDA", "US:WTW", "US:FOX"]);
});

test("13F 的正股与期权分行列出,标的只打一个标签", () => {
  const position = (ticker, type) => ({ ticker, type, name: ticker, value: 1, shares: 1 });
  const fund = { positions: [
    position("US:AMD", "Put(看空)"), position("US:BE", "股票"), position("US:BE", "Call"), position("US:AMD", "股票"),
    position("314911108", "股票"),   // 没有对照代码的 CUSIP 不进表
  ] };
  assert.deepEqual(buildRows(["US:AMD"], fund, null, null).map((r) => [r.symbol, r.tags.join("+"), !!r.isPut]),
    [["US:AMD", "watch+salp", true], ["US:BE", "salp", false]]);
});

test("简报状态:当天的打勾,更早的写日期,近几天都没有的给破折号", () => {
  assert.equal(briefMark({ date: etDate() }), "✅");
  assert.equal(briefMark({ date: "2026-12-25" }), "12-25");
  assert.equal(briefMark(null), "—");
});

test("按评分排序:没有评分的总在最后,排在负分后面", () => {
  const rows = [["A", null], ["B", -5], ["C", 60], ["D", null], ["E", -100]].map(([symbol, score]) => ({ symbol, score, tags: ["watch"], sector: "x" }));
  const order = (sort) => filterAndSort(rows, new Set(), ALL_SECTORS, sort, {}, null).map((r) => r.symbol).join("");
  assert.equal(order("scoreDesc"), "CBEAD");
  assert.equal(order("scoreAsc"), "EBCAD");
  assert.equal(order("tag"), "CBEAD");
});

test("首页盘中条:快照超过 30 分钟没更新就不再显示", () => {
  // 2026-12-11(周五)收盘前的最后一份,整个周末都是 live 分支上最新的
  const live = { at: "2026-12-11T20:59:17+00:00", events: [{ symbol: "US:CRWV", type: "新低" }] };
  const shown = (now) => freshEvents(live, Date.parse(now)).length;
  assert.deepEqual([shown("2026-12-11T21:04:00Z"), shown("2026-12-11T21:29:00Z"), shown("2026-12-11T21:30:00Z"), shown("2026-12-12T15:00:00Z")], [1, 1, 0, 0]);
  assert.deepEqual(freshEvents(null, 0), []);
});
