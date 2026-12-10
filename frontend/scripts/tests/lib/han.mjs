// 找出源码里注释之外的中文字符。界面文案应该都在 lib/i18n 的词典里;
// 确实要留在代码里的中文(与 feed / Python 约定的标识词,如 "看多")在同一行写 `// i18n-ignore: 原因`。
//   node scripts/tests/lib/han.mjs app/desk components/desk     列出这些路径下剩余的中文
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const HAN = /[一-鿿]/;
export const FRONTEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

/** 去掉注释后仍含中文的行:[{ line, text }]。字符串里的 // (如网址)不当作注释。 */
export function hanLines(source) {
  const out = [];
  let inBlock = false;
  source.split("\n").forEach((raw, i) => {
    if (raw.includes("i18n-ignore")) return;
    let text = "";
    let quote = null;
    for (let k = 0; k < raw.length; k++) {
      const two = raw.slice(k, k + 2);
      if (inBlock) { if (two === "*/") { inBlock = false; k++; } continue; }
      if (quote) {
        text += raw[k];
        if (raw[k] === "\\") { text += raw[++k] ?? ""; continue; }
        if (raw[k] === quote) quote = null;
        continue;
      }
      if (two === "/*") { inBlock = true; k++; continue; }
      if (two === "//") break;
      if (raw[k] === '"' || raw[k] === "'" || raw[k] === "`") quote = raw[k];
      text += raw[k];
    }
    if (HAN.test(text)) out.push({ line: i + 1, text: raw.trim() });
  });
  return out;
}

export function sourceFiles(target) {
  const full = path.resolve(FRONTEND, target);
  if (statSync(full).isFile()) return [full];
  return readdirSync(full, { recursive: true })
    .map((rel) => path.join(full, rel))
    .filter((f) => /\.(ts|tsx)$/.test(f) && statSync(f).isFile());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  let total = 0;
  for (const target of process.argv.slice(2)) {
    for (const file of sourceFiles(target)) {
      for (const { line, text } of hanLines(readFileSync(file, "utf8"))) {
        total++;
        console.log(`${path.relative(FRONTEND, file)}:${line}: ${text.slice(0, 140)}`);
      }
    }
  }
  console.log(`${total} 行含中文`);
  process.exit(total ? 1 : 0);
}
