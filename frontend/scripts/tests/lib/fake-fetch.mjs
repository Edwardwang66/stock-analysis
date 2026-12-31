// 测试用的 fetch 替身:按顺序匹配规则,记录每次请求的地址。规则没匹配上的请求一律当作网络失败。
export function installFetch(rules) {
  const calls = [];
  globalThis.fetch = async (url) => {
    const href = String(url);
    calls.push(href);
    for (const [pattern, reply] of rules) {
      if (!pattern.test(href)) continue;
      const result = typeof reply === "function" ? reply(href) : reply;
      if (result === "fail") throw new Error("network down");
      if (typeof result === "number") return { ok: false, status: result, json: async () => ({}), text: async () => "" };
      return { ok: true, status: 200, json: async () => result, text: async () => JSON.stringify(result) };
    }
    throw new Error(`unexpected request: ${href}`);
  };
  return calls;
}

/** Yahoo chart 接口的最小应答:两根日线。chartPreviousClose 故意给错,用到它的代码会算错涨跌。 */
export function yahooChart(price, prevClose = price) {
  return { chart: { result: [{
    meta: { regularMarketPrice: price, regularMarketTime: 1765411200, chartPreviousClose: prevClose / 2, currency: "USD" },
    timestamp: [1765324800, 1765411200],
    indicators: { quote: [{ open: [1, 2], high: [2, 3], low: [0.5, 1.5], close: [prevClose, price], volume: [10, 20] }] },
  }] } };
}

export const SNAPSHOT_URL = /raw\.githubusercontent\.com\/.+\/live\/feed\/intraday\/latest\.json/;
export const hostOf = (href) => new URL(href).host;
