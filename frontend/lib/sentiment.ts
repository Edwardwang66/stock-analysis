// 加密恐惧贪婪指数(alternative.me,免费、CORS 开放、无 key)。
import { getLang, translate, type Key, type Lang } from "./i18n";

export interface FearGreed { value: number; label: string; at: number }

// 接口返回的英文分类 → 文案键;不认识的分类原样显示
const LABELS: Record<string, Key> = {
  "Extreme Fear": "analysis.sentiment.extremeFear", Fear: "analysis.sentiment.fear", Neutral: "analysis.sentiment.neutral",
  Greed: "analysis.sentiment.greed", "Extreme Greed": "analysis.sentiment.extremeGreed",
};

// 缓存接口的原始分类,label 在每次返回时按语言生成,切换语言不用等缓存过期
let cache: { value: number; classification: string; ts: number; at: number } | null = null;

function withLabel(c: { value: number; classification: string; ts: number }, lang: Lang): FearGreed {
  const key = LABELS[c.classification];
  return { value: c.value, label: key ? translate(lang, key) : c.classification, at: c.ts };
}

export async function getFearGreed(lang: Lang = getLang()): Promise<FearGreed | null> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return withLabel(cache, lang);
  try {
    const r = await fetch("https://api.alternative.me/fng/?limit=1");
    const j = await r.json();
    const d = j?.data?.[0];
    if (!d) return null;
    cache = { value: Number(d.value), classification: d.value_classification || "", ts: Number(d.timestamp) * 1000, at: Date.now() };
    return withLabel(cache, lang);
  } catch {
    return null;
  }
}

export function fngColor(value: number): string {
  if (value <= 25) return "#ef5350";
  if (value <= 45) return "#f7935a";
  if (value <= 55) return "#f7b500";
  if (value <= 75) return "#9ccc65";
  return "#26a69a";
}
