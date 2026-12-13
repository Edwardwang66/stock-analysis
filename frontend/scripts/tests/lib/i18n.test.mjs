// 词典与取词函数:两种语言的键一致,占位符成对,缺键时退回英文。
import assert from "node:assert/strict";
import test from "node:test";

import { en } from "../../../lib/i18n/en/index.ts";
import { zh } from "../../../lib/i18n/zh/index.ts";
import { DEFAULT_LANG, getLang, term, translate } from "../../../lib/i18n/index.ts";

function leaves(node, prefix = "") {
  return Object.entries(node).flatMap(([k, v]) => (typeof v === "string" ? [[`${prefix}${k}`, v]] : leaves(v, `${prefix}${k}.`)));
}
const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

test("默认语言是英文;没有浏览器环境时也是英文", () => {
  assert.equal(DEFAULT_LANG, "en");
  assert.equal(getLang(), "en");
});

test("中英文词典的键完全一致", () => {
  assert.deepEqual(leaves(zh).map(([k]) => k).sort(), leaves(en).map(([k]) => k).sort());
});

test("每条文案在两种语言里用的占位符相同", () => {
  const zhText = Object.fromEntries(leaves(zh));
  for (const [key, text] of leaves(en)) {
    assert.deepEqual(placeholders(zhText[key]), placeholders(text), key);
  }
});

test("英文词典里没有中文,文案不为空", () => {
  for (const [key, text] of leaves(en)) {
    assert.ok(text.trim().length > 0, `${key} 为空`);
    assert.ok(!/[一-鿿]/.test(text), `${key} 含中文: ${text}`);
  }
});

test("translate:替换占位符,未提供的占位符保留原样", () => {
  assert.equal(translate("en", "nav.home"), "Home");
  assert.equal(translate("zh", "nav.home"), "首页");
  assert.equal(translate("zh", "nav.hotkey", { label: "首页", key: "h" }), "首页 · 快捷键 g h");
  assert.equal(translate("en", "time.secondsAgo", {}), "{n}s ago");
  assert.equal(translate("en", "no.such.key"), "no.such.key");
});

test("term:feed 里的中文标识词按当前语言显示,不认识的词原样返回", () => {
  const t = (key, params) => translate("en", key, params);
  assert.equal(term(t, "看多"), "Bullish");
  assert.equal(term(t, "强烈看空"), "Strong bearish");
  assert.equal(term(t, "观望"), "观望");
  assert.equal(term(t, null), "");
});
