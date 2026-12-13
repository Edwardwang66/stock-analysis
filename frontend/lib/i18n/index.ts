"use client";
// 界面国际化:默认英文,中文为翻译(决策 D1)。
//
// - 文案全部放在 lib/i18n/en/*.ts 与 lib/i18n/zh/*.ts,按命名空间分文件;en 是键的来源,
//   zh 的类型由 en 推出,缺键或多键都过不了类型检查。
// - 组件里:const t = useT();  t("home.title")  t("tracker.picks", { n: 3 })
// - 非组件代码(lib 里生成展示文字的函数)接收 lang 参数,用 translate(lang, key, params)。
// - 语言存在 localStorage 的 ui:lang;股票名称的中英文切换(lib/names.ts)用的是同一个设置。
import { useEffect, useMemo, useState } from "react";

import { en } from "./en";
import { zh } from "./zh";

export type Lang = "en" | "zh";
export const DEFAULT_LANG: Lang = "en";
const LS_LANG = "ui:lang";
const EVT = "ui:langchange";
const DICTS = { en, zh } as const;

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];
/** 词典里全部可用的键,如 "nav.home"。 */
export type Key = Leaves<typeof en>;
export type Params = Record<string, string | number>;
export type T = (key: Key, params?: Params) => string;

export function getLang(): Lang {
  if (typeof window === "undefined") return DEFAULT_LANG;
  const saved = window.localStorage.getItem(LS_LANG);
  return saved === "zh" || saved === "en" ? saved : DEFAULT_LANG;
}

export function setLang(lang: Lang): void {
  window.localStorage.setItem(LS_LANG, lang);
  document.documentElement.lang = lang;
  window.dispatchEvent(new CustomEvent(EVT));
}

// 页面首次水合完成后为 true。之后才挂载的组件(数据加载完才出现的区块)可以直接用保存的语言,
// 不必先按默认语言渲染一帧、再触发一次依赖语言的副作用。
let hydrated = false;

/** 响应式语言。服务端渲染与水合时用默认语言(与静态 HTML 一致),之后换成用户保存的语言并监听切换。 */
export function useLang(): Lang {
  const [lang, setLangState] = useState<Lang>(() => (hydrated ? getLang() : DEFAULT_LANG));
  useEffect(() => {
    hydrated = true;
    const sync = () => {
      const current = getLang();
      setLangState(current);
      document.documentElement.lang = current;
    };
    sync();
    window.addEventListener(EVT, sync);
    return () => window.removeEventListener(EVT, sync);
  }, []);
  return lang;
}

function lookup(dict: unknown, key: string): string | undefined {
  let node = dict;
  for (const part of key.split(".")) {
    if (node == null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

/** 取文案并替换 {name} 占位符。键不存在时返回键本身,方便在页面上发现。 */
export function translate(lang: Lang, key: Key, params?: Params): string {
  const text = lookup(DICTS[lang], key) ?? lookup(en, key) ?? key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

export function useT(): T {
  const lang = useLang();
  return useMemo<T>(() => (key, params) => translate(lang, key, params), [lang]);
}

// feed 数据和分析函数里用中文词作为标识(看多、超买……),它们要和 Python 侧一致,不能翻译掉;
// 展示时用 term() 换成当前语言。不在表里的词原样返回。
const TERM_KEYS: Record<string, Key> = {
  看多: "terms.bullish", 看空: "terms.bearish", 中性: "terms.neutral",
  强烈看多: "terms.strongBullish", 强烈看空: "terms.strongBearish",
  超买: "terms.overbought", 超卖: "terms.oversold",
  涨停: "terms.limitUp", 跌停: "terms.limitDown", 盘前: "terms.preMarket", 盘后: "terms.afterHours",
};
export function term(t: T, token: string | null | undefined): string {
  if (!token) return "";
  const key = TERM_KEYS[token];
  return key ? t(key) : token;
}
