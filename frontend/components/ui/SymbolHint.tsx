"use client";
// 代码输入框下方的提示:不带市场前缀的代码会被补全(AAPL → US:AAPL),这里把补全结果说出来;
// 认不出来时说明怎么写,而不是只把提交按钮变灰。
import { useLang, useT } from "@/lib/i18n";
import { nameOf } from "@/lib/markets";
import { normalizeSymbol } from "@/lib/symbols";

export default function SymbolHint({ input }: { input: string }) {
  const t = useT();
  const lang = useLang();
  const raw = input.trim();
  if (!raw) return null;
  const symbol = normalizeSymbol(raw);
  if (!symbol) return <span className="field-hint bad" role="alert">{t("form.symbolUnknown")}</span>;
  const name = nameOf(symbol, lang);
  return <span className="field-hint">{t("form.symbolResolved", { symbol })}{name && name !== symbol.split(":")[1] ? ` · ${name}` : ""}</span>;
}
